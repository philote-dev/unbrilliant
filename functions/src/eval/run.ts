import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import {
  DEFAULT_GATEWAY_BASE_URL,
  type ProviderSettings,
} from "../modelConfig"
import { createCompleter, type Completer } from "../modelProvider"
import { generateHint, type HintArgs } from "../poly/hint"
import { probeQuestion, type ProbeArgs } from "../poly/probe"
import {
  scoreExplanationDiagnostic,
  type ScoreArgs,
} from "../poly/score"
import { EVAL_FIXTURES } from "./fixtures"
import {
  MetricsResponseError,
  createTrueFoundryMetricsClient,
  type CampaignMetrics,
  type MetricsClient,
} from "./metrics"
import { loadCampaignReports, renderMarkdownReport } from "./report"
import type {
  EvalAttempt,
  EvalFixture,
  EvalReport,
} from "./types"
import {
  summarizeAttempts,
  validateScore,
  validateShortText,
  type Validation,
} from "./validators"

const DEFAULT_CAMPAIGN = "model-provider-2026-07-16"
const DEFAULT_REPETITIONS = 3
const DEFAULT_REQUEST_CAP = 100
const DEFAULT_BUDGET_CAP_USD = 10
const METRICS_SYNC_TIMEOUT_MS = 5_000
const METRICS_POLL_INTERVAL_MS = 250

interface EvalOptions {
  models: string[]
  campaignId: string
  repetitions: number
  requestCap: number
  budgetCapUsd: number
}

export interface EvalRunnerDependencies {
  env: NodeJS.ProcessEnv
  fixtures: EvalFixture[]
  createRunId(): string
  nowIso(): string
  nowMs(): number
  metricsNowMs(): number
  sleep(durationMs: number): Promise<void>
  createCompleter(settings: ProviderSettings): Completer
  createMetricsClient(metricsUrl: string, apiKey: string): MetricsClient
  ensureDirectory(path: string): Promise<void>
  writeFile(path: string, contents: string): Promise<void>
  loadCampaignReports(
    resultsDirectory: string,
    campaignId: string,
  ): Promise<EvalReport[]>
  writeOutput(line: string): void
}

class UsageError extends Error {}
class ConfigurationError extends Error {}
class BudgetCapReachedError extends Error {}
class MetricsSynchronizationError extends Error {}

function positiveInteger(name: string, value: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new UsageError(`${name} must be a positive integer`)
  }
  return parsed
}

function positiveNumber(name: string, value: string): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new UsageError(`${name} must be a positive number`)
  }
  return parsed
}

function optionValues(args: string[]): Map<string, string> {
  if (args.length % 2 !== 0) throw new UsageError("Every option needs a value")
  const values = new Map<string, string>()
  const allowed = new Set([
    "--models",
    "--campaign",
    "--repetitions",
    "--max-requests",
    "--max-cost-usd",
  ])
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]
    const value = args[index + 1]
    if (!name || !allowed.has(name)) {
      throw new UsageError(`Unsupported option: ${name ?? ""}`)
    }
    if (values.has(name)) throw new UsageError(`Duplicate option: ${name}`)
    if (value === undefined) throw new UsageError(`${name} needs a value`)
    values.set(name, value)
  }
  return values
}

export function parseEvalArgs(args: string[]): EvalOptions {
  const values = optionValues(args)
  const rawModels = values.get("--models")
  if (!rawModels?.trim()) throw new UsageError("Missing required --models")
  const models = rawModels.split(",").map((model) => model.trim())
  if (
    models.some(
      (model) =>
        !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(model),
    )
  ) {
    throw new UsageError("--models contains an invalid model ID")
  }
  if (new Set(models).size !== models.length) {
    throw new UsageError("--models must not contain duplicates")
  }

  const campaignId = values.get("--campaign")?.trim() || DEFAULT_CAMPAIGN
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(campaignId)) {
    throw new UsageError("--campaign contains an invalid campaign ID")
  }

  return {
    models,
    campaignId,
    repetitions: values.has("--repetitions")
      ? positiveInteger("--repetitions", values.get("--repetitions")!)
      : DEFAULT_REPETITIONS,
    requestCap: values.has("--max-requests")
      ? positiveInteger("--max-requests", values.get("--max-requests")!)
      : DEFAULT_REQUEST_CAP,
    budgetCapUsd: values.has("--max-cost-usd")
      ? positiveNumber("--max-cost-usd", values.get("--max-cost-usd")!)
      : DEFAULT_BUDGET_CAP_USD,
  }
}

function maximumRequestsPerAttempt(fixture: EvalFixture): number {
  return fixture.feature === "score" ? 1 : 2
}

function plannedPaidRequests(
  options: EvalOptions,
  fixtures: EvalFixture[],
): number {
  const requestsPerRepetition = fixtures.reduce(
    (total, fixture) => total + maximumRequestsPerAttempt(fixture),
    0,
  )
  return options.models.length * options.repetitions * requestsPerRepetition
}

async function evaluateFixture(
  completer: Completer,
  model: string,
  fixture: EvalFixture,
): Promise<Validation> {
  if (fixture.feature === "hint") {
    const result = await generateHint(
      completer,
      model,
      fixture.input as unknown as HintArgs,
    )
    return validateShortText(
      result.hint,
      Number(fixture.expected.maxSentences),
    )
  }
  if (fixture.feature === "score") {
    const diagnostic = await scoreExplanationDiagnostic(
      completer,
      model,
      fixture.input as unknown as ScoreArgs,
    )
    if (!diagnostic.parseable) {
      return { passed: false, reasons: ["unparseable response"] }
    }
    return validateScore(diagnostic.result, fixture.expected)
  }
  const result = await probeQuestion(
    completer,
    model,
    fixture.input as unknown as ProbeArgs,
  )
  return validateShortText(
    result.question,
    Number(fixture.expected.maxSentences),
  )
}

function durationMs(started: number, ended: number): number {
  return Math.max(0, Math.round((ended - started) * 100) / 100)
}

function safeCompleter(
  completer: Completer,
  requestCap: number,
  count: { value: number },
): Completer {
  return {
    async complete(request) {
      if (count.value >= requestCap) {
        throw new ConfigurationError("Paid request cap reached")
      }
      count.value += 1
      return completer.complete(request)
    },
  }
}

function providerSettings(
  deps: EvalRunnerDependencies,
  apiKey: string,
  campaignId: string,
  runId: string,
  model: string,
  fixture: EvalFixture,
): ProviderSettings {
  return {
    provider: "truefoundry",
    apiKey,
    baseURL: deps.env.AI_BASE_URL?.trim() || DEFAULT_GATEWAY_BASE_URL,
    metadata: {
      feature: fixture.feature,
      candidate: model,
      campaign: campaignId,
      experiment_run: runId,
      fixture: fixture.id,
    },
  }
}

async function reconcileMetrics(
  metricsClient: MetricsClient,
  campaignId: string,
  expectedRequestCount: number,
  deps: Pick<EvalRunnerDependencies, "metricsNowMs" | "sleep">,
): Promise<CampaignMetrics> {
  const deadline = deps.metricsNowMs() + METRICS_SYNC_TIMEOUT_MS
  while (true) {
    const metrics = await metricsClient.queryCampaign(campaignId)
    if (metrics.requestCount >= expectedRequestCount) return metrics
    if (deps.metricsNowMs() >= deadline) {
      throw new MetricsSynchronizationError(
        "Metrics synchronization timed out",
      )
    }
    await deps.sleep(METRICS_POLL_INTERVAL_MS)
  }
}

function metricsDelta(
  current: CampaignMetrics,
  previous: CampaignMetrics,
): Pick<EvalAttempt, "inputTokens" | "outputTokens" | "costUsd"> {
  const inputTokens = current.inputTokens - previous.inputTokens
  const outputTokens = current.outputTokens - previous.outputTokens
  const costUsd = current.costInUSD - previous.costInUSD
  if (inputTokens < 0 || outputTokens < 0 || costUsd < 0) {
    throw new MetricsResponseError("Metrics response was malformed")
  }
  return { inputTokens, outputTokens, costUsd }
}

function reportPaths(): {
  resultsDirectory: string
  markdownPath: string
} {
  const functionsRoot = resolve(__dirname, "../..")
  return {
    resultsDirectory: resolve(functionsRoot, ".eval-results"),
    markdownPath: resolve(
      functionsRoot,
      "../docs/plans/2026-07-16-model-provider-evaluation.md",
    ),
  }
}

export async function runEvaluation(
  args: string[],
  deps: EvalRunnerDependencies,
): Promise<EvalReport> {
  const options = parseEvalArgs(args)
  if (deps.env.CI?.trim()) {
    throw new ConfigurationError("Model evaluation is disabled in CI")
  }
  const planned = plannedPaidRequests(options, deps.fixtures)
  if (planned > options.requestCap) {
    throw new UsageError(
      `Planned paid requests ${planned} exceed request cap ${options.requestCap}`,
    )
  }
  const apiKey = deps.env.AI_API_KEY?.trim()
  if (!apiKey) throw new ConfigurationError("AI_API_KEY is required")
  const metricsUrl = deps.env.AI_METRICS_URL?.trim()
  if (!metricsUrl) {
    throw new ConfigurationError("AI_METRICS_URL is required")
  }

  const runId = deps.createRunId()
  const startedAt = deps.nowIso()
  const paidRequests = { value: 0 }
  const attempts: EvalAttempt[] = []
  const metricsClient = deps.createMetricsClient(metricsUrl, apiKey)
  let campaignMetrics = await metricsClient.queryCampaign(options.campaignId)
  if (campaignMetrics.costInUSD >= options.budgetCapUsd) {
    throw new BudgetCapReachedError("Paid cost cap reached")
  }

  for (const model of options.models) {
    for (
      let repetition = 1;
      repetition <= options.repetitions;
      repetition += 1
    ) {
      for (const fixture of deps.fixtures) {
        if (campaignMetrics.costInUSD >= options.budgetCapUsd) {
          throw new BudgetCapReachedError("Paid cost cap reached")
        }
        const metricsBeforeAttempt = campaignMetrics
        const paidRequestsBeforeAttempt = paidRequests.value
        const completer = safeCompleter(
          deps.createCompleter(
            providerSettings(
              deps,
              apiKey,
              options.campaignId,
              runId,
              model,
              fixture,
            ),
          ),
          options.requestCap,
          paidRequests,
        )
        const started = deps.nowMs()
        const validation = await evaluateFixture(completer, model, fixture)
        const ended = deps.nowMs()
        campaignMetrics = await reconcileMetrics(
          metricsClient,
          options.campaignId,
          metricsBeforeAttempt.requestCount +
            paidRequests.value -
            paidRequestsBeforeAttempt,
          deps,
        )
        const usage = metricsDelta(campaignMetrics, metricsBeforeAttempt)
        attempts.push({
          fixtureId: fixture.id,
          feature: fixture.feature,
          model,
          repetition,
          passed: validation.passed,
          reasons: validation.reasons,
          durationMs: durationMs(started, ended),
          ...usage,
        })
      }
    }
  }

  const report: EvalReport = {
    campaignId: options.campaignId,
    runId,
    startedAt,
    models: options.models,
    requestCap: options.requestCap,
    requestCount: paidRequests.value,
    budgetCapUsd: options.budgetCapUsd,
    campaignMetrics,
    attempts,
    summaries: summarizeAttempts(attempts),
  }
  const paths = reportPaths()
  await deps.ensureDirectory(paths.resultsDirectory)
  const rawPath = resolve(paths.resultsDirectory, `${runId}.json`)
  await deps.writeFile(rawPath, `${JSON.stringify(report, null, 2)}\n`)
  const loadedReports = await deps.loadCampaignReports(
    paths.resultsDirectory,
    options.campaignId,
  )
  const campaignReports = loadedReports.some(
    (loaded) => loaded.runId === report.runId,
  )
    ? loadedReports
    : [...loadedReports, report]
  await deps.writeFile(
    paths.markdownPath,
    renderMarkdownReport(campaignReports),
  )
  return report
}

function redactedErrorClass(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError"
  const name = error.constructor.name
  return /^[A-Za-z][A-Za-z0-9]*$/.test(name) ? name : "Error"
}

const defaultDependencies: EvalRunnerDependencies = {
  env: process.env,
  fixtures: EVAL_FIXTURES,
  createRunId: randomUUID,
  nowIso: () => new Date().toISOString(),
  nowMs: () => performance.now(),
  metricsNowMs: () => performance.now(),
  sleep: (durationMs) =>
    new Promise((resolveSleep) => setTimeout(resolveSleep, durationMs)),
  createCompleter,
  createMetricsClient: (metricsUrl, apiKey) =>
    createTrueFoundryMetricsClient({ metricsUrl, apiKey }),
  ensureDirectory: async (path) => {
    await mkdir(path, { recursive: true })
  },
  writeFile,
  loadCampaignReports,
  writeOutput: (line) => process.stdout.write(`${line}\n`),
}

export async function main(): Promise<void> {
  try {
    const report = await runEvaluation(
      process.argv.slice(2),
      defaultDependencies,
    )
    defaultDependencies.writeOutput(JSON.stringify({
      status: "ok",
      runId: report.runId,
      requests: report.requestCount,
      attempts: report.attempts.length,
    }))
  } catch (error) {
    defaultDependencies.writeOutput(JSON.stringify({
      status: "failed",
      error: redactedErrorClass(error),
    }))
    process.exitCode = 1
  }
}

if (require.main === module) {
  void main()
}
