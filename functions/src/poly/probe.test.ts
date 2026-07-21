import { logger } from "firebase-functions"
import { afterEach, describe, it, expect, vi } from "vitest"
import { polyProbe, probeQuestion } from "./probe"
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

function completer(...replies: string[]): Completer {
  const fn = vi.fn()
  for (const r of replies) fn.mockResolvedValueOnce(r)
  return { complete: fn }
}

const base = { conceptId: "stacks", propositionId: "P1", explanation: "I push cards" }

describe("probeQuestion", () => {
  it("returns a clean probe question on the first try", async () => {
    const c = completer("What happens to the card you set down most recently?")
    const res = await probeQuestion(c, "m", base)
    expect(res.question).toBe("What happens to the card you set down most recently?")
    expect(c.complete).toHaveBeenCalledTimes(1)
    const call = (c.complete as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(call.user).toContain("Ask whether the newest or oldest item leaves first")
    expect(call.user).toContain("Do not ask which physical part is accessible")
  })

  it("regenerates once when the probe leaks the withheld proposition token", async () => {
    const c = completer("Is it LIFO here?", "Which card can you take off first?")
    const res = await probeQuestion(c, "m", base)
    expect(res.question).toBe("Which card can you take off first?")
    expect(c.complete).toHaveBeenCalledTimes(2)
  })

  it("returns null when even the retry leaks", async () => {
    const c = completer("It is LIFO.", "Still last in first out.")
    const res = await probeQuestion(c, "m", base)
    expect(res.question).toBeNull()
  })

  it("returns null for an unknown concept or proposition (no model call)", async () => {
    const c = completer("unused")
    expect((await probeQuestion(c, "m", { ...base, propositionId: "ZZ" })).question).toBeNull()
    expect(c.complete).not.toHaveBeenCalled()
  })

  it("caps an oversized explanation before sending it to the model", async () => {
    const c = completer("What can you reach first?")
    await probeQuestion(c, "m", { conceptId: "stacks", propositionId: "P1", explanation: "y".repeat(20000) })
    const call = (c.complete as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(call.user.length).toBeLessThan(6000)
  })

  it("targets the missing dimension without re-asking what the learner already said", async () => {
    const c = completer("What part of the structure can you reach?")

    await probeQuestion(c, "m", {
      conceptId: "stacks",
      propositionId: "P2",
      explanation: "A stack is first in, last out.",
    })

    const call = (c.complete as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(call.system).toContain("Do not claim an incorrect answer is correct")
    expect(call.user).toContain("Ask which physical part")
    expect(call.user).toContain("Do not ask which item leaves first")
  })

  it("normalizes forbidden dash punctuation in learner-facing questions", async () => {
    const c = completer("Good start \u2014 what can you reach?")

    const result = await probeQuestion(c, "m", base)

    expect(result.question).toBe("Good start, what can you reach?")
  })
})

describe("polyProbe callable", () => {
  it("contains unsupported provider configuration with the fail-soft result", async () => {
    process.env.AI_PROVIDER = "unsupported"
    process.env.AI_API_KEY = "test"
    const errorLog = vi.spyOn(logger, "error").mockImplementation(() => undefined)

    const result = await polyProbe.run({
      data: base,
    } as Parameters<typeof polyProbe.run>[0])

    expect(result).toEqual({ question: null })
    expect(errorLog).toHaveBeenCalledWith("polyProbe failed", {
      feature: "probe",
      provider: "unknown",
      model: "unknown",
      error: "Error",
    })
  })
})
