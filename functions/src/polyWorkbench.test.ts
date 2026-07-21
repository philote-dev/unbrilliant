import { afterEach, describe, expect, it, vi } from "vitest"
import type { MeasuredCompleter } from "./modelProvider"
import {
  parseWorkbenchRequest,
  polyWorkbenchCatalog,
  polyWorkbenchRole,
  runWorkbenchRole,
  type PolyWorkbenchDependencies,
} from "./polyWorkbench"

function measuredCompleter(
  content: string,
  usage = { inputTokens: 80, outputTokens: 20, totalTokens: 100 },
): MeasuredCompleter {
  return {
    complete: vi.fn().mockResolvedValue({ content, usage }),
  }
}

function deps(completer: MeasuredCompleter): PolyWorkbenchDependencies {
  return {
    nowMs: vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(35),
    createCompleter: vi.fn().mockReturnValue(completer),
  }
}

describe("parseWorkbenchRequest", () => {
  it("rejects a model outside the approved local catalog", () => {
    expect(() =>
      parseWorkbenchRequest({
        role: "hint",
        model: "unknown/model",
        scenarioId: "stacks",
        input: {},
      }),
    ).toThrow("Select an approved model")
  })
})

describe("emulator-only callables", () => {
  const original = process.env.FUNCTIONS_EMULATOR

  afterEach(() => {
    if (original === undefined) delete process.env.FUNCTIONS_EMULATOR
    else process.env.FUNCTIONS_EMULATOR = original
  })

  it("rejects the role callable before provider construction outside the emulator", async () => {
    process.env.FUNCTIONS_EMULATOR = "false"

    await expect(
      polyWorkbenchRole.run({
        data: {
          role: "hint",
          model: "openai-group/gpt-5.4-nano",
          scenarioId: "stacks",
          input: {},
        },
      } as Parameters<typeof polyWorkbenchRole.run>[0]),
    ).rejects.toMatchObject({ code: "failed-precondition" })
  })

  it("returns the allowlisted catalog only from the emulator", async () => {
    process.env.FUNCTIONS_EMULATOR = "true"

    await expect(
      polyWorkbenchCatalog.run({} as Parameters<typeof polyWorkbenchCatalog.run>[0]),
    ).resolves.toHaveLength(7)
  })
})

describe("runWorkbenchRole", () => {
  it("runs the selected model through the existing giveaway-safe hint generator", async () => {
    const completer = measuredCompleter("Which card can you actually reach next?")

    const result = await runWorkbenchRole(
      parseWorkbenchRequest({
        role: "hint",
        model: "aws-bedrock/qwen.qwen3-32b-v1-0",
        scenarioId: "stacks",
        input: {},
      }),
      deps(completer),
    )

    expect(result.role).toBe("hint")
    expect(result.model.id).toBe("aws-bedrock/qwen.qwen3-32b-v1-0")
    expect(result.output).toEqual({ hint: "Which card can you actually reach next?" })
    expect(result.usage).toEqual({ inputTokens: 80, outputTokens: 20, totalTokens: 100 })
    expect(result.requestCount).toBe(1)
    expect(result.estimatedCostUsd).toBeCloseTo(0.0000316, 10)
    expect(result.diagnostics).toEqual({
      attempts: [
        {
          request: expect.objectContaining({
            model: "aws-bedrock/qwen.qwen3-32b-v1-0",
            system: expect.stringContaining("one short tutoring hint"),
            user: expect.stringContaining("Learner built"),
          }),
          rawResponse: "Which card can you actually reach next?",
        },
      ],
      decomposition: null,
    })
    const trace = JSON.stringify(result.diagnostics)
    expect(trace).not.toContain("Authorization")
    expect(trace).not.toContain("x-tfy")
    expect(trace).not.toContain("gateway-key-do-not-record")
  })

  it("normalizes score output from the selected score model", async () => {
    const completer = measuredCompleter(
      '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"covered"}],"weakest":null}',
    )

    const result = await runWorkbenchRole(
      parseWorkbenchRequest({
        role: "score",
        model: "openai-group/gpt-5.4-nano",
        scenarioId: "stacks",
        input: {
          explanation: "The newest card is on top, so it is the first one I can remove.",
        },
      }),
      deps(completer),
    )

    expect(result.output).toEqual({
      scores: [
        { id: "P1", verdict: "covered" },
        { id: "P2", verdict: "covered" },
      ],
      weakest: null,
    })
    expect(result.durationMs).toBe(25)
    expect(result.diagnostics).toMatchObject({
      attempts: [
        {
          request: expect.objectContaining({
            model: "openai-group/gpt-5.4-nano",
            system: expect.stringContaining("Score each proposition independently"),
            user: expect.stringContaining("Learner explanation:"),
            temperature: 0,
          }),
          rawResponse: expect.stringContaining('"P2","verdict":"covered"'),
        },
      ],
      decomposition: {
        conceptId: "stacks",
        selectedProbeId: null,
        propositions: [
          { id: "P1", verdict: "covered", probeFocus: expect.any(String) },
          { id: "P2", verdict: "covered", probeFocus: expect.any(String) },
        ],
      },
    })
  })

  it("retains every local model candidate when hint safety retries", async () => {
    const completer: MeasuredCompleter = {
      complete: vi
        .fn()
        .mockResolvedValueOnce({
          content: "It is LIFO.",
          usage: { inputTokens: 80, outputTokens: 4, totalTokens: 84 },
        })
        .mockResolvedValueOnce({
          content: "Which card can you actually reach next?",
          usage: { inputTokens: 80, outputTokens: 8, totalTokens: 88 },
        }),
    }

    const result = await runWorkbenchRole(
      parseWorkbenchRequest({
        role: "hint",
        model: "aws-bedrock/qwen.qwen3-32b-v1-0",
        scenarioId: "stacks",
        input: {},
      }),
      deps(completer),
    )

    expect(result.diagnostics.attempts).toHaveLength(2)
    expect(result.diagnostics.attempts.map((attempt) => attempt.rawResponse)).toEqual([
      "It is LIFO.",
      "Which card can you actually reach next?",
    ])
  })
})
