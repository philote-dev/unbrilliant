import { describe, it, expect, vi, beforeEach } from "vitest"
import { httpsCallable } from "firebase/functions"

const { mockCallable } = vi.hoisted(() => ({ mockCallable: vi.fn() }))

vi.mock("firebase/functions", () => ({
  httpsCallable: vi.fn(() => mockCallable),
}))
vi.mock("@/lib/firebase", () => ({ functions: {} }))

import { polyHealthCheck } from "./polyClient"

describe("polyHealthCheck client", () => {
  beforeEach(() => mockCallable.mockReset())

  it("returns the callable's result data", async () => {
    mockCallable.mockResolvedValue({
      data: {
        ok: true,
        provider: "truefoundry",
        model: "openai-group/gpt-5.4-nano",
        reply: "pong",
        uid: null,
      },
    })
    const res = await polyHealthCheck()
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(
      expect.anything(),
      "polyHealthCheck",
    )
    expect(res).toEqual({
      ok: true,
      provider: "truefoundry",
      model: "openai-group/gpt-5.4-nano",
      reply: "pong",
      uid: null,
    })
  })
})

describe("requestHint client", () => {
  beforeEach(() => mockCallable.mockReset())

  it("calls the polyHint callable and returns its data", async () => {
    const { requestHint } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({ data: { hint: "a nudge" } })

    const res = await requestHint({
      stageId: "stacks-and-queues",
      skill: "stackConstruct",
      discipline: "stack",
      learnerOrder: ["A", "B", "C"],
    })

    expect(res).toEqual({ hint: "a nudge" })
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyHint")
  })
})

describe("checkpoint client helpers", () => {
  beforeEach(() => mockCallable.mockReset())

  it("scoreExplanation calls polyScore and returns its data", async () => {
    const { scoreExplanation } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({
      data: { scores: [{ id: "P1", verdict: "covered" }], weakest: null },
    })
    const res = await scoreExplanation({ conceptId: "stacks", explanation: "x" })
    expect(res.weakest).toBeNull()
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyScore")
  })

  it("requestProbe calls polyProbe and returns its data", async () => {
    const { requestProbe } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({ data: { question: "a probe?" } })
    const res = await requestProbe({ conceptId: "stacks", propositionId: "P1", explanation: "x" })
    expect(res.question).toBe("a probe?")
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyProbe")
  })
})

describe("Poly workbench client helpers", () => {
  beforeEach(() => mockCallable.mockReset())

  it("loads the local model catalog from the workbench callable", async () => {
    const { loadPolyWorkbenchCatalog } = await import("./polyClient")
    mockCallable.mockResolvedValue({
      data: [
        {
          id: "openai-group/gpt-5.4-nano",
          label: "GPT-5.4 nano",
          inputUsdPerMillion: 0.2,
          outputUsdPerMillion: 1.25,
          priceReference: "OpenAI list price",
        },
      ],
    })

    await expect(loadPolyWorkbenchCatalog()).resolves.toHaveLength(1)
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyWorkbenchCatalog")
  })

  it("runs one selected role through the emulator-only workbench callable", async () => {
    const { runPolyWorkbenchRole } = await import("./polyClient")
    mockCallable.mockResolvedValue({
      data: { role: "hint", output: { hint: "Look at the top card." } },
    })

    await expect(
      runPolyWorkbenchRole({
        role: "hint",
        model: "aws-bedrock/qwen.qwen3-32b-v1-0",
        scenarioId: "stacks",
        input: {},
      }),
    ).resolves.toMatchObject({
      role: "hint",
      output: { hint: "Look at the top card." },
    })
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyWorkbenchRole")
  })
})

describe("voice client helpers", () => {
  beforeEach(() => mockCallable.mockReset())

  it("speak calls polySpeak and returns its data", async () => {
    const { speak } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({ data: { audio: "QUJD", mime: "audio/mpeg" } })
    const res = await speak({ text: "hello" })
    expect(res).toEqual({ audio: "QUJD", mime: "audio/mpeg" })
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polySpeak")
  })

  it("transcribe calls polyTranscribe and returns its data", async () => {
    const { transcribe } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({ data: { text: "spoken" } })
    const res = await transcribe({ audio: "QUJD", mime: "audio/webm" })
    expect(res).toEqual({ text: "spoken" })
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(expect.anything(), "polyTranscribe")
  })

  it("realtimeToken calls polyRealtimeToken and returns its data", async () => {
    const { realtimeToken } = await import("./polyClient")
    const { httpsCallable } = await import("firebase/functions")
    mockCallable.mockResolvedValue({
      data: { token: "ek_x", expiresAt: 123, model: "gpt-4o-transcribe" },
    })
    const res = await realtimeToken()
    expect(res).toEqual({ token: "ek_x", expiresAt: 123, model: "gpt-4o-transcribe" })
    expect(vi.mocked(httpsCallable)).toHaveBeenCalledWith(
      expect.anything(),
      "polyRealtimeToken",
    )
  })
})
