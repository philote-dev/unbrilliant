import { logger } from "firebase-functions"
import { afterEach, describe, it, expect, vi } from "vitest"
import {
  polyScore,
  scoreExplanation,
  scoreExplanationDiagnostic,
} from "./score"
import type { Completer } from "../modelProvider"

const originalProvider = process.env.AI_PROVIDER
const originalApiKey = process.env.AI_API_KEY

afterEach(() => {
  if (originalProvider === undefined) delete process.env.AI_PROVIDER
  else process.env.AI_PROVIDER = originalProvider
  if (originalApiKey === undefined) delete process.env.AI_API_KEY
  else process.env.AI_API_KEY = originalApiKey
  vi.restoreAllMocks()
})

function completer(reply: string): Completer {
  return { complete: vi.fn().mockResolvedValue(reply) }
}

const base = { conceptId: "stacks", explanation: "last thing in is first out" }

describe("scoreExplanation", () => {
  it("parses a clean JSON verdict and surfaces the weakest", async () => {
    const c = completer(
      '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"partial"}],"weakest":"P2"}',
    )
    const res = await scoreExplanation(c, "m", base)
    expect(res.scores).toEqual([
      { id: "P1", verdict: "covered" },
      { id: "P2", verdict: "missing" },
      { id: "P3", verdict: "partial" },
    ])
    expect(res.weakest).toBe("P2")
  })

  it("tolerates JSON wrapped in prose", async () => {
    const c = completer('Here you go: {"scores":[{"id":"P1","verdict":"covered"}],"weakest":null} thanks')
    const res = await scoreExplanation(c, "m", base)
    expect(res.scores[0]).toEqual({ id: "P1", verdict: "covered" })
  })

  it("falls back to all-covered (no probe) when the reply is not parseable", async () => {
    const c = completer("sorry I cannot do that")
    const res = await scoreExplanation(c, "m", base)
    expect(res.scores.every((s) => s.verdict === "covered")).toBe(true)
    expect(res.weakest).toBeNull()

    const diagnostic = await scoreExplanationDiagnostic(c, "m", base)
    expect(diagnostic.result).toEqual(res)
    expect(diagnostic.parseable).toBe(false)
  })

  it("derives the weakest (first missing) when the model omits or mis-states it", async () => {
    const c = completer(
      '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}]}',
    )
    const res = await scoreExplanation(c, "m", base)
    expect(res.weakest).toBe("P2")
  })

  it("returns empty and no weakest for an unknown concept (no model call)", async () => {
    const c = completer("unused")
    const res = await scoreExplanation(c, "m", { conceptId: "nope", explanation: "x" })
    expect(res).toEqual({ scores: [], weakest: null })
    expect(c.complete).not.toHaveBeenCalled()
  })

  it("caps an oversized explanation before sending it to the model", async () => {
    const c = completer('{"scores":[{"id":"P1","verdict":"covered"}],"weakest":null}')
    await scoreExplanation(c, "m", { conceptId: "stacks", explanation: "x".repeat(20000) })
    const call = (c.complete as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(call.user.length).toBeLessThan(6000)
  })
})

describe("polyScore callable", () => {
  it("contains unsupported provider configuration with the fail-soft result", async () => {
    process.env.AI_PROVIDER = "unsupported"
    process.env.AI_API_KEY = "test"
    const errorLog = vi.spyOn(logger, "error").mockImplementation(() => undefined)

    const result = await polyScore.run({
      data: base,
    } as Parameters<typeof polyScore.run>[0])

    expect(result).toEqual({ scores: [], weakest: null })
    expect(errorLog).toHaveBeenCalledWith("polyScore failed", {
      feature: "score",
      provider: "unknown",
      model: "unknown",
      error: "Error",
    })
  })
})
