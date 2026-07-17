import { describe, expect, it, vi } from "vitest"
import type { ProviderSettings } from "../modelConfig"
import type { Completer } from "../modelProvider"
import {
  parseEvalArgs,
  runEvaluation,
  type EvalRunnerDependencies,
} from "./run"
import type { EvalFixture, EvalReport } from "./types"

const SCORE_FIXTURE: EvalFixture = {
  id: "score-reviewed",
  feature: "score",
  input: {
    conceptId: "stacks",
    explanation: "learner-explanation-do-not-record",
  },
  expected: { P1: "covered", P2: "missing", P3: "missing" },
}

const HINT_FIXTURE: EvalFixture = {
  id: "hint-reviewed",
  feature: "hint",
  input: {
    stageId: "stacks-and-queues",
    skill: "stackConstruct",
    discipline: "stack",
    learnerOrder: ["A", "B", "C"],
  },
  expected: { nonNull: "true", maxSentences: "2" },
}

function dependencies(
  overrides: Partial<EvalRunnerDependencies> = {},
): EvalRunnerDependencies {
  let metricsQueryCount = 0
  return {
    env: {
      AI_API_KEY: "gateway-key-do-not-record",
      AI_METRICS_URL: "https://metrics.test/api/svc/v1/llm-gateway/metrics/query",
    },
    fixtures: [SCORE_FIXTURE],
    createRunId: () => "run-before-requests",
    nowIso: () => "2026-07-16T12:00:00.000Z",
    nowMs: vi.fn()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(140),
    createCompleter: vi.fn().mockReturnValue({
      complete: vi.fn().mockResolvedValue(
        '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}],"weakest":"P2"}',
      ),
    }),
    createMetricsClient: vi.fn().mockReturnValue({
      queryCampaign: vi.fn().mockImplementation(async () => {
        const requestCount = metricsQueryCount
        metricsQueryCount += 1
        return {
          requestCount,
          inputTokens: requestCount * 10,
          outputTokens: requestCount * 5,
          costInUSD: requestCount * 0.01,
        }
      }),
    }),
    sleep: vi.fn().mockResolvedValue(undefined),
    metricsNowMs: vi.fn(() => 0),
    ensureDirectory: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    loadCampaignReports: vi.fn().mockResolvedValue([]),
    writeOutput: vi.fn(),
    ...overrides,
  }
}

describe("parseEvalArgs", () => {
  it("requires explicit models and validates positive bounded values", () => {
    expect(() => parseEvalArgs([])).toThrow("Missing required --models")
    expect(() =>
      parseEvalArgs(["--models", "candidate", "--max-cost-usd", "0"]),
    ).toThrow("--max-cost-usd must be a positive number")
    expect(() =>
      parseEvalArgs(["--models", "candidate", "--max-requests", "2.5"]),
    ).toThrow("--max-requests must be a positive integer")
  })
})

describe("runEvaluation", () => {
  it("fails closed when AI_METRICS_URL is missing", async () => {
    const deps = dependencies({
      env: { AI_API_KEY: "gateway-key-do-not-record" },
    })

    await expect(
      runEvaluation(["--models", "candidate"], deps),
    ).rejects.toThrow("AI_METRICS_URL is required")
    expect(deps.createMetricsClient).not.toHaveBeenCalled()
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })

  it.each([
    "Metrics API authentication failed",
    "Metrics API unavailable",
  ])("fails closed on preflight error: %s", async (safeMessage) => {
    const queryCampaign = vi.fn().mockRejectedValue(new Error(safeMessage))
    const deps = dependencies({
      createMetricsClient: vi.fn().mockReturnValue({ queryCampaign }),
    })

    await expect(
      runEvaluation(["--models", "candidate"], deps),
    ).rejects.toThrow(safeMessage)
    expect(queryCampaign).toHaveBeenCalledTimes(1)
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })

  it("refuses a worst-case request plan over the cap before setup or calls", async () => {
    const createRunId = vi.fn(() => "unused-run")
    const deps = dependencies({
      fixtures: [
        {
          ...SCORE_FIXTURE,
          id: "hint-reviewed",
          feature: "hint",
          expected: { nonNull: "true", maxSentences: "2" },
        },
      ],
      createRunId,
    })

    await expect(
      runEvaluation(
        ["--models", "candidate", "--repetitions", "2", "--max-requests", "3"],
        deps,
      ),
    ).rejects.toThrow("Planned paid requests 4 exceed request cap 3")

    expect(createRunId).not.toHaveBeenCalled()
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })

  it("refuses paid evaluation in CI", async () => {
    const deps = dependencies({
      env: { AI_API_KEY: "gateway-key-do-not-record", CI: "true" },
    })

    await expect(
      runEvaluation(["--models", "candidate"], deps),
    ).rejects.toThrow("Model evaluation is disabled in CI")
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })

  it("records two paid requests for one retrying hint attempt", async () => {
    const complete = vi.fn()
      .mockResolvedValueOnce("Use last in first out.")
      .mockResolvedValueOnce("Look again at the first move.")
    const deps = dependencies({
      fixtures: [HINT_FIXTURE],
      createCompleter: vi.fn().mockReturnValue({ complete }),
    })

    const report = await runEvaluation(
      [
        "--models",
        "candidate",
        "--repetitions",
        "1",
        "--max-requests",
        "2",
      ],
      deps,
    )

    expect(complete).toHaveBeenCalledTimes(2)
    expect(report.attempts).toHaveLength(1)
    expect(report.requestCount).toBe(2)
  })

  it("creates per-attempt metadata and writes only bounded aggregate data", async () => {
    const events: string[] = []
    const createdSettings: ProviderSettings[] = []
    let writtenRawReport: EvalReport | undefined
    const createCompleter = vi.fn((settings: ProviderSettings): Completer => {
      events.push("createCompleter")
      createdSettings.push(settings)
      return {
        complete: vi.fn().mockImplementation(async () => {
          events.push("complete")
          return '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}],"weakest":"P2"}'
        }),
      }
    })
    const writeFile = vi.fn().mockImplementation(
      async (path: string, contents: string) => {
        if (path.endsWith(".json")) {
          writtenRawReport = JSON.parse(contents) as EvalReport
        }
      },
    )
    const deps = dependencies({
      createRunId: () => {
        events.push("createRunId")
        return "run-before-requests"
      },
      createCompleter,
      writeFile,
      loadCampaignReports: vi.fn().mockImplementation(async () =>
        writtenRawReport ? [writtenRawReport] : [],
      ),
      nowMs: vi.fn()
        .mockReturnValueOnce(100)
        .mockReturnValueOnce(140)
        .mockReturnValueOnce(200)
        .mockReturnValueOnce(260),
    })

    const report = await runEvaluation(
      [
        "--models",
        "candidate-a",
        "--campaign",
        "campaign-reviewed",
        "--repetitions",
        "2",
        "--max-requests",
        "2",
        "--max-cost-usd",
        "7.5",
      ],
      deps,
    )

    expect(events[0]).toBe("createRunId")
    expect(createdSettings).toHaveLength(2)
    expect(createdSettings.map((settings) => settings.metadata)).toEqual([
      {
        feature: "score",
        candidate: "candidate-a",
        campaign: "campaign-reviewed",
        experiment_run: "run-before-requests",
        fixture: "score-reviewed",
      },
      {
        feature: "score",
        candidate: "candidate-a",
        campaign: "campaign-reviewed",
        experiment_run: "run-before-requests",
        fixture: "score-reviewed",
      },
    ])
    expect(report).toMatchObject({
      campaignId: "campaign-reviewed",
      runId: "run-before-requests",
      models: ["candidate-a"],
      requestCap: 2,
      requestCount: 2,
      budgetCapUsd: 7.5,
    })
    expect(report.attempts).toHaveLength(2)
    expect(report.attempts.every((attempt) => attempt.inputTokens === 10)).toBe(
      true,
    )
    expect(report.attempts.every((attempt) => attempt.outputTokens === 5)).toBe(
      true,
    )
    expect(
      report.attempts.every((attempt) => typeof attempt.costUsd === "number"),
    ).toBe(true)

    const rawJson = JSON.stringify(writtenRawReport)
    const markdownWrite = writeFile.mock.calls.find(([path]) =>
      String(path).endsWith("2026-07-16-model-provider-evaluation.md"),
    )
    expect(markdownWrite).toBeDefined()
    const markdown = String(markdownWrite?.[1])
    for (const secret of [
      "gateway-key-do-not-record",
      "learner-explanation-do-not-record",
      "weakest",
      '"scores"',
    ]) {
      expect(rawJson).not.toContain(secret)
      expect(markdown).not.toContain(secret)
    }
  })

  it("reconciles cumulative metrics and records attempt token and cost deltas", async () => {
    const queryCampaign = vi.fn()
      .mockResolvedValueOnce({
        requestCount: 10,
        inputTokens: 100,
        outputTokens: 50,
        costInUSD: 1,
      })
      .mockResolvedValueOnce({
        requestCount: 11,
        inputTokens: 112,
        outputTokens: 56,
        costInUSD: 1.25,
      })
    const deps = dependencies({
      createMetricsClient: vi.fn().mockReturnValue({ queryCampaign }),
    })

    const report = await runEvaluation(
      [
        "--models",
        "candidate",
        "--repetitions",
        "1",
        "--max-requests",
        "1",
      ],
      deps,
    )

    expect(queryCampaign).toHaveBeenCalledTimes(2)
    expect(report.attempts[0]).toMatchObject({
      inputTokens: 12,
      outputTokens: 6,
      costUsd: 0.25,
    })
    expect(report.campaignMetrics).toEqual({
      requestCount: 11,
      inputTokens: 112,
      outputTokens: 56,
      costInUSD: 1.25,
    })
    expect(report.summaries[0]).toMatchObject({
      inputTokens: 12,
      outputTokens: 6,
      reportedCostUsd: 0.25,
    })
  })

  it("includes cumulative prior-run spend in the preflight cap check", async () => {
    const complete = vi.fn()
    const deps = dependencies({
      createCompleter: vi.fn().mockReturnValue({ complete }),
      createMetricsClient: vi.fn().mockReturnValue({
        queryCampaign: vi.fn().mockResolvedValue({
          requestCount: 40,
          inputTokens: 400,
          outputTokens: 200,
          costInUSD: 10,
        }),
      }),
    })

    await expect(
      runEvaluation(["--models", "candidate"], deps),
    ).rejects.toThrow("Paid cost cap reached")
    expect(deps.createCompleter).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
  })

  it("stops before another attempt when reconciled campaign cost reaches the cap", async () => {
    const complete = vi.fn().mockResolvedValue(
      '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}],"weakest":"P2"}',
    )
    const queryCampaign = vi.fn()
      .mockResolvedValueOnce({
        requestCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        costInUSD: 9.9,
      })
      .mockResolvedValueOnce({
        requestCount: 1,
        inputTokens: 10,
        outputTokens: 5,
        costInUSD: 10,
      })
    const deps = dependencies({
      createCompleter: vi.fn().mockReturnValue({ complete }),
      createMetricsClient: vi.fn().mockReturnValue({ queryCampaign }),
    })

    await expect(
      runEvaluation(
        [
          "--models",
          "candidate",
          "--repetitions",
          "2",
          "--max-requests",
          "2",
        ],
        deps,
      ),
    ).rejects.toThrow("Paid cost cap reached")
    expect(complete).toHaveBeenCalledTimes(1)
    expect(deps.createCompleter).toHaveBeenCalledTimes(1)
  })

  it("aborts on metrics ingestion lag after a bounded timeout", async () => {
    const complete = vi.fn().mockResolvedValue(
      '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}],"weakest":"P2"}',
    )
    const queryCampaign = vi.fn().mockResolvedValue({
      requestCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      costInUSD: 0,
    })
    const deps = dependencies({
      createCompleter: vi.fn().mockReturnValue({ complete }),
      createMetricsClient: vi.fn().mockReturnValue({ queryCampaign }),
      metricsNowMs: vi.fn()
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(5_001),
    })

    await expect(
      runEvaluation(
        [
          "--models",
          "candidate",
          "--repetitions",
          "2",
          "--max-requests",
          "2",
        ],
        deps,
      ),
    ).rejects.toThrow("Metrics synchronization timed out")
    expect(complete).toHaveBeenCalledTimes(1)
    expect(deps.createCompleter).toHaveBeenCalledTimes(1)
    expect(deps.sleep).toHaveBeenCalled()
  })

  it("stops on provider errors without writing raw errors or partial artifacts", async () => {
    const deps = dependencies({
      createCompleter: vi.fn().mockReturnValue({
        complete: vi.fn().mockRejectedValue(
          new Error("401 Authorization gateway-key-do-not-record"),
        ),
      }),
    })

    await expect(
      runEvaluation(["--models", "candidate"], deps),
    ).rejects.toThrow("401 Authorization")
    expect(deps.writeFile).not.toHaveBeenCalled()
  })
})
