import { logger } from "firebase-functions"
import { afterEach, describe, expect, it, vi } from "vitest"
import { polySpeak, synthesizeSpeech } from "./speak"
import type { Speaker } from "../modelProvider"

const { createSpeakerMock, resolveProviderSettingsMock } = vi.hoisted(() => ({
  createSpeakerMock: vi.fn(),
  resolveProviderSettingsMock: vi.fn(),
}))

vi.mock("../modelProvider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../modelProvider")>()),
  createSpeaker: createSpeakerMock,
}))

vi.mock("../modelConfig", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../modelConfig")>()),
  resolveProviderSettings: resolveProviderSettingsMock,
}))

const originalEnv = {
  AI_API_KEY: process.env.AI_API_KEY,
  AI_TTS_MODEL: process.env.AI_TTS_MODEL,
  AI_TTS_VOICE: process.env.AI_TTS_VOICE,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  createSpeakerMock.mockReset()
  resolveProviderSettingsMock.mockReset()
  vi.restoreAllMocks()
})

function fakeSpeaker(bytes: number[], mime = "audio/mpeg"): Speaker {
  return {
    speak: vi.fn().mockResolvedValue({
      audio: Buffer.from(bytes),
      mime,
    }),
  }
}

function endpointSecrets(
  callable: unknown,
): Array<{ key: string }> | undefined {
  return (
    callable as {
      __endpoint?: {
        secretEnvironmentVariables?: Array<{ key: string }>
      }
    }
  ).__endpoint?.secretEnvironmentVariables
}

describe("synthesizeSpeech", () => {
  it("returns base64 audio with the provider-reported MIME type", async () => {
    const speaker = fakeSpeaker([1, 2, 3], "audio/wav")
    const out = await synthesizeSpeech(speaker, "m", "alloy", { text: "hello" })
    expect(out).toEqual({ audio: Buffer.from([1, 2, 3]).toString("base64"), mime: "audio/wav" })
    const arg = (speaker.speak as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(arg.model).toBe("m")
    expect(arg.voice).toBe("alloy")
    expect(arg.text).toBe("hello")
    expect(typeof arg.instructions).toBe("string")
    expect(arg.instructions.length).toBeGreaterThan(0)
  })

  it("returns nulls and does not call the speaker for empty text", async () => {
    const speaker = fakeSpeaker([1])
    const out = await synthesizeSpeech(speaker, "m", "alloy", { text: "   " })
    expect(out).toEqual({ audio: null, mime: null })
    expect(speaker.speak).not.toHaveBeenCalled()
  })

  it("truncates very long text before synthesizing", async () => {
    const speaker = fakeSpeaker([9])
    await synthesizeSpeech(speaker, "m", "alloy", { text: "x".repeat(5000) })
    const arg = (speaker.speak as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(arg.text.length).toBeLessThanOrEqual(600)
  })
})

describe("polySpeak callable", () => {
  it("binds the generic gateway credential and sends TTS feature metadata", async () => {
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_TTS_MODEL = "gateway-tts-model"
    process.env.AI_TTS_VOICE = "gateway-voice"
    resolveProviderSettingsMock.mockReturnValue({
      provider: "truefoundry",
      apiKey: "gateway-test-key",
      baseURL: "https://gateway.test/api/llm",
      metadata: {
        feature: "tts",
        user_id: "learner",
      },
    })
    const speaker = fakeSpeaker([1, 2, 3])
    createSpeakerMock.mockReturnValue(speaker)

    const result = await polySpeak.run({
      auth: { uid: "learner" },
      data: { text: "Hello" },
    } as Parameters<typeof polySpeak.run>[0])

    expect(endpointSecrets(polySpeak)).toEqual([{ key: "AI_API_KEY" }])
    expect(resolveProviderSettingsMock).toHaveBeenCalledWith("gateway-test-key", {
      feature: "tts",
      user_id: "learner",
    })
    expect(createSpeakerMock).toHaveBeenCalledWith({
      provider: "truefoundry",
      apiKey: "gateway-test-key",
      baseURL: "https://gateway.test/api/llm",
      metadata: {
        feature: "tts",
        user_id: "learner",
      },
    })
    expect(result).toEqual({
      audio: Buffer.from([1, 2, 3]).toString("base64"),
      mime: "audio/mpeg",
    })
  })

  it("contains gateway TTS failures with safe diagnostics", async () => {
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_TTS_MODEL = "gateway-tts-model"
    process.env.AI_TTS_VOICE = "gateway-voice"
    resolveProviderSettingsMock.mockReturnValue({
      provider: "truefoundry",
      apiKey: "gateway-test-key",
      baseURL: "https://gateway.test/api/llm",
      metadata: {
        feature: "tts",
        user_id: "anonymous",
      },
    })
    createSpeakerMock.mockImplementation(() => {
      throw new TypeError("provider detail")
    })
    const errorLog = vi.spyOn(logger, "error").mockImplementation(() => undefined)

    const result = await polySpeak.run({
      data: { text: "" },
    } as Parameters<typeof polySpeak.run>[0])

    expect(result).toEqual({ audio: null, mime: null })
    expect(errorLog).toHaveBeenCalledWith("polySpeak failed", {
      feature: "tts",
      provider: "truefoundry",
      model: "gateway-tts-model",
      voice: "gateway-voice",
      error: "TypeError",
    })
  })
})
