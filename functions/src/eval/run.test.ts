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
  return {
    env: { AI_API_KEY: "gateway-key-do-not-record" },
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
        experiment_run: "run-before-requests",
        fixture: "score-reviewed",
      },
      {
        feature: "score",
        candidate: "candidate-a",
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
    expect(report.attempts.every((attempt) => attempt.inputTokens === null)).toBe(
      true,
    )
    expect(report.attempts.every((attempt) => attempt.outputTokens === null)).toBe(
      true,
    )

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
