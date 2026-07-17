import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { loadCampaignReports, renderMarkdownReport } from "./report"

describe("renderMarkdownReport", () => {
  it("renders synchronized campaign tokens and cost without sensitive fields", () => {
    const markdown = renderMarkdownReport([
      {
        campaignId: "campaign-reviewed",
        runId: "run-reviewed",
        startedAt: "2026-07-16T12:00:00.000Z",
        models: ["candidate-a"],
        requestCap: 100,
        requestCount: 1,
        budgetCapUsd: 10,
        campaignMetrics: {
          requestCount: 8,
          inputTokens: 120,
          outputTokens: 30,
          costInUSD: 0.75,
        },
        attempts: [
          {
            fixtureId: "score-a",
            feature: "score",
            model: "candidate-a",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 120,
            inputTokens: 20,
            outputTokens: 5,
            costUsd: 0.15,
          },
        ],
        summaries: [
          {
            model: "candidate-a",
            attempts: 1,
            passed: 1,
            passRate: 1,
            p95DurationMs: 120,
            inputTokens: 20,
            outputTokens: 5,
            reportedCostUsd: 0.15,
          },
        ],
      },
    ])

    expect(markdown).toContain("**Campaign request count:** 8")
    expect(markdown).toContain("**Campaign input tokens:** 120")
    expect(markdown).toContain("**Campaign output tokens:** 30")
    expect(markdown).toContain("**Campaign cost:** 0.7500 USD")
  })

  it("renders only reviewed aggregate fields and threshold decisions", () => {
    const unsafeSentinels = {
      apiKey: "sk-test-do-not-render",
      authorization: "Bearer authorization-do-not-render",
      prompt: "prompt-do-not-render",
      learnerExplanation: "learner-explanation-do-not-render",
      modelOutput: "model-output-do-not-render",
      rawError: "raw-error-do-not-render",
      ephemeralToken: "token-do-not-render",
    }
    const reports = [
      {
        campaignId: "campaign-reviewed",
        runId: "run-reviewed-a",
        startedAt: "2026-07-16T12:00:00.000Z",
        models: ["candidate-a"],
        requestCap: 100,
        requestCount: 4,
        budgetCapUsd: 10,
        attempts: [
          {
            fixtureId: "hint-a",
            feature: "hint",
            model: "candidate-a",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 100,
            inputTokens: null,
            outputTokens: null,
            ...unsafeSentinels,
          },
          {
            fixtureId: "score-a",
            feature: "score",
            model: "candidate-a",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 120,
            inputTokens: null,
            outputTokens: null,
          },
          {
            fixtureId: "probe-a",
            feature: "probe",
            model: "candidate-a",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 90,
            inputTokens: null,
            outputTokens: null,
          },
        ],
        summaries: [
          {
            model: "candidate-a",
            attempts: 3,
            passed: 3,
            passRate: 1,
            p95DurationMs: 120,
            inputTokens: 0,
            outputTokens: 0,
            reportedCostUsd: null,
            ...unsafeSentinels,
          },
        ],
        ...unsafeSentinels,
      },
      {
        campaignId: "campaign-reviewed",
        runId: "run-reviewed-b",
        startedAt: "2026-07-16T13:00:00.000Z",
        models: ["candidate-b"],
        requestCap: 100,
        requestCount: 5,
        budgetCapUsd: 10,
        attempts: [
          {
            fixtureId: "hint-b",
            feature: "hint",
            model: "candidate-b",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 200,
            inputTokens: null,
            outputTokens: null,
          },
          {
            fixtureId: "score-b",
            feature: "score",
            model: "candidate-b",
            repetition: 1,
            passed: false,
            reasons: ["unparseable response"],
            durationMs: 350,
            inputTokens: null,
            outputTokens: null,
          },
          {
            fixtureId: "probe-b",
            feature: "probe",
            model: "candidate-b",
            repetition: 1,
            passed: true,
            reasons: [],
            durationMs: 180,
            inputTokens: null,
            outputTokens: null,
          },
        ],
        summaries: [
          {
            model: "candidate-b",
            attempts: 3,
            passed: 2,
            passRate: 2 / 3,
            p95DurationMs: 350,
            inputTokens: 0,
            outputTokens: 0,
            reportedCostUsd: null,
          },
        ],
      },
    ]

    const markdown = renderMarkdownReport(reports as never)

    expect(markdown).toContain("**Run:** `run-reviewed-b`")
    expect(markdown).toContain("`run-reviewed-a`, `run-reviewed-b`")
    expect(markdown).toContain("`candidate-a`: pass")
    expect(markdown).toContain("`candidate-b`: fail")
    expect(markdown).toContain("Hint safety and format")
    expect(markdown).toContain("Score agreement and parseability")
    expect(markdown).toContain("Probe safety and format")
    expect(markdown).toContain("100.0% pass")
    expect(markdown).toContain("p95 120 ms")
    expect(markdown).toContain("**Request count:** 9")
    expect(markdown).toContain("**Attempt count:** 6")
    expect(markdown).toContain("(1 attempt)")
    expect(markdown).not.toContain("(1 requests)")
    expect(markdown).toContain("TrueFoundry reported cost: not yet synchronized")
    expect(markdown).toContain("Thresholds: 95.0% pass rate")

    for (const sentinel of Object.values(unsafeSentinels)) {
      expect(markdown).not.toContain(sentinel)
    }
  })

  it("loads legacy reports without presenting attempts as actual requests", async () => {
    const directory = await mkdtemp(join(tmpdir(), "model-eval-report-"))
    const legacyReport = {
      campaignId: "campaign-reviewed",
      runId: "legacy-run",
      startedAt: "2026-07-16T11:00:00.000Z",
      models: ["candidate-a"],
      requestCap: 100,
      budgetCapUsd: 10,
      attempts: [
        {
          fixtureId: "score-a",
          feature: "score",
          model: "candidate-a",
          repetition: 1,
          passed: true,
          reasons: [],
          durationMs: 120,
          inputTokens: null,
          outputTokens: null,
        },
      ],
      summaries: [
        {
          model: "candidate-a",
          attempts: 1,
          passed: 1,
          passRate: 1,
          p95DurationMs: 120,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostUsd: null,
        },
      ],
    }

    try {
      await writeFile(
        join(directory, "legacy-run.json"),
        JSON.stringify(legacyReport),
      )
      const reports = await loadCampaignReports(
        directory,
        "campaign-reviewed",
      )

      expect(reports).toHaveLength(1)
      expect(reports[0].requestCount).toBeNull()
      const markdown = renderMarkdownReport(reports)
      expect(markdown).toContain(
        "**Request count:** unavailable for 1 legacy run",
      )
      expect(markdown).toContain("**Attempt count:** 1")
      expect(markdown).not.toContain("**Request count:** 1")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
