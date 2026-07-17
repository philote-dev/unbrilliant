import { logger } from "firebase-functions"
import { afterEach, describe, expect, it, vi } from "vitest"
import { polySpeak, synthesizeSpeech } from "./speak"
import type { Speaker } from "../modelProvider"

const { createSpeakerMock } = vi.hoisted(() => ({
  createSpeakerMock: vi.fn(),
}))

vi.mock("../modelProvider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../modelProvider")>()),
  createSpeaker: createSpeakerMock,
}))

const originalEnv = {
  AI_TTS_MODEL: process.env.AI_TTS_MODEL,
  AI_TTS_VOICE: process.env.AI_TTS_VOICE,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_TTS_API_KEY: process.env.OPENAI_TTS_API_KEY,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  createSpeakerMock.mockReset()
  vi.restoreAllMocks()
})

function fakeSpeaker(bytes: number[]): Speaker {
  return { speak: vi.fn().mockResolvedValue(Buffer.from(bytes)) }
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
  it("returns base64 audio + mime for non-empty text", async () => {
    const speaker = fakeSpeaker([1, 2, 3])
    const out = await synthesizeSpeech(speaker, "m", "alloy", { text: "hello" })
    expect(out).toEqual({ audio: Buffer.from([1, 2, 3]).toString("base64"), mime: "audio/mpeg" })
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
  it("uses only the direct TTS credential without gateway settings", async () => {
    process.env.AI_TTS_MODEL = "direct-tts-model"
    process.env.AI_TTS_VOICE = "direct-voice"
    delete process.env.OPENAI_API_KEY
    process.env.OPENAI_TTS_API_KEY = "direct-tts-test-key"
    const speaker = fakeSpeaker([1, 2, 3])
    createSpeakerMock.mockReturnValue(speaker)

    const result = await polySpeak.run({
      auth: { uid: "learner" },
      data: { text: "" },
    } as Parameters<typeof polySpeak.run>[0])

    expect(endpointSecrets(polySpeak)).toEqual([
      { key: "OPENAI_TTS_API_KEY" },
    ])
    expect(createSpeakerMock).toHaveBeenCalledWith({
      provider: "openai",
      apiKey: "direct-tts-test-key",
      baseURL: undefined,
      metadata: {
        feature: "tts",
        user_id: "learner",
      },
    })
    expect(result).toEqual({ audio: null, mime: null })
    expect(speaker.speak).not.toHaveBeenCalled()
  })

  it("contains direct TTS failures with safe diagnostics", async () => {
    process.env.AI_TTS_MODEL = "direct-tts-model"
    process.env.AI_TTS_VOICE = "direct-voice"
    process.env.OPENAI_TTS_API_KEY = "direct-tts-test-key"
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
      provider: "openai",
      model: "direct-tts-model",
      voice: "direct-voice",
      error: "TypeError",
    })
  })
})
