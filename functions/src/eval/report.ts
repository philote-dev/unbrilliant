import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { percentile95 } from "./validators"
import type {
  EvalAttempt,
  EvalFeature,
  EvalReport,
  ModelSummary,
} from "./types"

const FEATURE_LABELS: Record<EvalFeature, string> = {
  hint: "Hint safety and format",
  score: "Score agreement and parseability",
  probe: "Probe safety and format",
}

const FEATURE_LATENCY_LIMIT_MS: Record<EvalFeature, number> = {
  hint: 2_500,
  score: 3_000,
  probe: 2_500,
}

const MIN_PASS_RATE = 0.95
const MIN_SCORE_PARSEABLE_RATE = 0.99

interface FeatureSummary {
  attempts: number
  passRate: number
  parseableRate: number
  p95DurationMs: number
}

function safeInline(value: string): string {
  return value.replace(/[\r\n`]/g, "_").slice(0, 200)
}

function percentage(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function summarizeFeature(
  attempts: EvalAttempt[],
  feature: EvalFeature,
): FeatureSummary {
  const featureAttempts = attempts.filter((attempt) => attempt.feature === feature)
  const passed = featureAttempts.filter((attempt) => attempt.passed).length
  const parseable = featureAttempts.filter(
    (attempt) => !attempt.reasons.includes("unparseable response"),
  ).length
  return {
    attempts: featureAttempts.length,
    passRate: featureAttempts.length === 0 ? 0 : passed / featureAttempts.length,
    parseableRate:
      featureAttempts.length === 0 ? 0 : parseable / featureAttempts.length,
    p95DurationMs: percentile95(
      featureAttempts.map((attempt) => attempt.durationMs),
    ),
  }
}

function candidatePasses(attempts: EvalAttempt[]): boolean {
  return (Object.keys(FEATURE_LABELS) as EvalFeature[]).every((feature) => {
    const summary = summarizeFeature(attempts, feature)
    return (
      summary.attempts > 0 &&
      summary.passRate >= MIN_PASS_RATE &&
      summary.p95DurationMs <= FEATURE_LATENCY_LIMIT_MS[feature] &&
      (feature !== "score" ||
        summary.parseableRate >= MIN_SCORE_PARSEABLE_RATE)
    )
  })
}

function reportedCost(
  reports: EvalReport[],
  model: string,
): number | null {
  const costs = reports.flatMap((report) =>
    report.summaries
      .filter((summary) => summary.model === model)
      .map((summary) => summary.reportedCostUsd),
  )
  if (costs.length === 0 || costs.some((cost) => cost === null)) return null
  return costs.reduce<number>((total, cost) => total + (cost ?? 0), 0)
}

function modelIds(reports: EvalReport[]): string[] {
  return [
    ...new Set(
      reports.flatMap((report) => [
        ...report.models,
        ...report.attempts.map((attempt) => attempt.model),
      ]),
    ),
  ]
}

function latestReport(reports: EvalReport[]): EvalReport {
  if (reports.length === 0) {
    throw new Error("At least one evaluation report is required")
  }
  return [...reports].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).at(-1)!
}

function costReviewThreshold(report: EvalReport): number {
  if (typeof report.costReviewThresholdUsd === "number") {
    return report.costReviewThresholdUsd
  }
  if (typeof report.budgetCapUsd === "number") return report.budgetCapUsd
  throw new Error("Evaluation report is missing its cost review threshold")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isAttempt(value: unknown): value is EvalAttempt {
  if (!isRecord(value)) return false
  return (
    typeof value.fixtureId === "string" &&
    (value.feature === "hint" ||
      value.feature === "score" ||
      value.feature === "probe") &&
    typeof value.model === "string" &&
    typeof value.repetition === "number" &&
    typeof value.passed === "boolean" &&
    Array.isArray(value.reasons) &&
    value.reasons.every((reason) => typeof reason === "string") &&
    typeof value.durationMs === "number" &&
    (typeof value.inputTokens === "number" || value.inputTokens === null) &&
    (typeof value.outputTokens === "number" || value.outputTokens === null)
  )
}

function isSummary(value: unknown): value is ModelSummary {
  if (!isRecord(value)) return false
  return (
    typeof value.model === "string" &&
    typeof value.attempts === "number" &&
    typeof value.passed === "number" &&
    typeof value.passRate === "number" &&
    typeof value.p95DurationMs === "number" &&
    typeof value.inputTokens === "number" &&
    typeof value.outputTokens === "number" &&
    (typeof value.reportedCostUsd === "number" ||
      value.reportedCostUsd === null)
  )
}

function parseReport(value: unknown): EvalReport | null {
  if (!isRecord(value)) return null
  if (
    typeof value.campaignId !== "string" ||
    typeof value.runId !== "string" ||
    typeof value.startedAt !== "string" ||
    !Array.isArray(value.models) ||
    !value.models.every((model) => typeof model === "string") ||
    typeof value.requestCap !== "number" ||
    (value.requestCount !== undefined &&
      value.requestCount !== null &&
      (typeof value.requestCount !== "number" ||
        !Number.isInteger(value.requestCount) ||
        value.requestCount < 0)) ||
    (typeof value.costReviewThresholdUsd !== "number" &&
      typeof value.budgetCapUsd !== "number") ||
    !Array.isArray(value.attempts) ||
    !value.attempts.every(isAttempt) ||
    !Array.isArray(value.summaries) ||
    !value.summaries.every(isSummary)
  ) {
    return null
  }
  return {
    campaignId: value.campaignId,
    runId: value.runId,
    startedAt: value.startedAt,
    models: value.models,
    requestCap: value.requestCap,
    requestCount:
      typeof value.requestCount === "number" ? value.requestCount : null,
    costReviewThresholdUsd:
      typeof value.costReviewThresholdUsd === "number"
        ? value.costReviewThresholdUsd
        : Number(value.budgetCapUsd),
    attempts: value.attempts,
    summaries: value.summaries,
  }
}

export async function loadCampaignReports(
  resultsDirectory: string,
  campaignId: string,
): Promise<EvalReport[]> {
  const entries = await readdir(resultsDirectory, { withFileTypes: true })
  const reports: EvalReport[] = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue
    try {
      const parsed = parseReport(
        JSON.parse(await readFile(join(resultsDirectory, entry.name), "utf8")),
      )
      if (parsed?.campaignId === campaignId) reports.push(parsed)
    } catch {
      continue
    }
  }
  return reports
}

export function renderMarkdownReport(reports: EvalReport[]): string {
  const latest = latestReport(reports)
  const models = modelIds(reports)
  const allAttempts = reports.flatMap((report) => report.attempts)
  const legacyRunCount = reports.filter(
    (report) => report.requestCount === null,
  ).length
  const knownRequestCount = reports.reduce(
    (total, report) => total + (report.requestCount ?? 0),
    0,
  )
  const requestCountLine =
    legacyRunCount === 0
      ? `**Request count:** ${knownRequestCount}`
      : `**Request count:** unavailable for ${legacyRunCount} legacy ${
          legacyRunCount === 1 ? "run" : "runs"
        }`
  const runIds = reports
    .map((report) => report.runId)
    .sort()
    .map((runId) => `\`${safeInline(runId)}\``)
    .join(", ")

  const candidateLines = models.map((model) => {
    const attempts = allAttempts.filter((attempt) => attempt.model === model)
    const passed = attempts.filter((attempt) => attempt.passed).length
    const passRate = attempts.length === 0 ? 0 : passed / attempts.length
    const p95 = percentile95(attempts.map((attempt) => attempt.durationMs))
    const decision = candidatePasses(attempts) ? "pass" : "fail"
    return (
      `- \`${safeInline(model)}\`: ${decision} with ${percentage(passRate)} ` +
      `aggregate pass rate and p95 ${Math.round(p95)} ms latency`
    )
  })

  const featureLines = models.flatMap((model) =>
    (Object.keys(FEATURE_LABELS) as EvalFeature[]).map((feature) => {
      const summary = summarizeFeature(
        allAttempts.filter((attempt) => attempt.model === model),
        feature,
      )
      const parseability =
        feature === "score"
          ? `, ${percentage(summary.parseableRate)} parseable`
          : ""
      return (
        `- \`${safeInline(model)}\` ${FEATURE_LABELS[feature]}: ` +
        `${percentage(summary.passRate)} pass${parseability}, ` +
        `p95 ${Math.round(summary.p95DurationMs)} ms ` +
        `(${summary.attempts} ${
          summary.attempts === 1 ? "attempt" : "attempts"
        })`
      )
    }),
  )

  const modelCosts = models.map((model) => ({
    model,
    cost: reportedCost(reports, model),
  }))
  const costsSynchronized = modelCosts.every(({ cost }) => cost !== null)
  const totalCost = costsSynchronized
    ? modelCosts.reduce((total, { cost }) => total + (cost ?? 0), 0)
    : null
  const costStatus =
    totalCost === null
      ? "TrueFoundry reported cost: unavailable"
      : `TrueFoundry reported cost: ${totalCost.toFixed(4)} USD`

  return [
    "# Model Provider Evaluation",
    "",
    `**Run:** \`${safeInline(latest.runId)}\``,
    `**Included runs:** ${runIds}`,
    `**Campaign:** \`${safeInline(latest.campaignId)}\``,
    "**Status:** Evidence collected; pending owner quality review",
    `**Request cap:** ${latest.requestCap}`,
    requestCountLine,
    `**Attempt count:** ${allAttempts.length}`,
    `**Cost review threshold:** ${costReviewThreshold(latest)} USD`,
    "This threshold is informational and not enforced by the repository.",
    "",
    "## Candidate decisions",
    "",
    ...candidateLines,
    "",
    "Thresholds: 95.0% pass rate, 99.0% score parseability, p95 2500 ms for hints and probes, and p95 3000 ms for scoring.",
    "",
    "## Feature results",
    "",
    ...featureLines,
    "",
    "## Cost verification",
    "",
    costStatus,
    "",
    "## Selection",
    "",
    "No production override is applied until owner review.",
    "",
  ].join("\n")
}
