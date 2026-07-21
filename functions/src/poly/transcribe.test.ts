import { logger } from "firebase-functions"
import { afterEach, describe, expect, it, vi } from "vitest"
import { polyTranscribe, transcribeAudio } from "./transcribe"
import type { Transcriber } from "../modelProvider"

const { createTranscriberMock } = vi.hoisted(() => ({
  createTranscriberMock: vi.fn(),
}))

vi.mock("../modelProvider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../modelProvider")>()),
  createTranscriber: createTranscriberMock,
}))

const originalEnv = {
  AI_API_KEY: process.env.AI_API_KEY,
  AI_BASE_URL: process.env.AI_BASE_URL,
  AI_PROVIDER: process.env.AI_PROVIDER,
  AI_STT_MODEL: process.env.AI_STT_MODEL,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  FUNCTIONS_EMULATOR: process.env.FUNCTIONS_EMULATOR,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  createTranscriberMock.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fakeTranscriber(text: string): Transcriber {
  return { transcribe: vi.fn().mockResolvedValue(text) }
}

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64")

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

describe("transcribeAudio", () => {
  it("decodes base64 audio, derives a filename from the mime, and returns trimmed text", async () => {
    const t = fakeTranscriber("  spoken answer  ")
    const out = await transcribeAudio(t, "m", { audio: b64([1, 2, 3]), mime: "audio/webm;codecs=opus" })
    expect(out).toEqual({ text: "spoken answer" })
    const arg = (t.transcribe as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(arg.filename).toBe("speech.webm")
    expect(arg.model).toBe("m")
  })

  it.each([
    ["audio/webm;codecs=opus", "speech.webm"],
    ["audio/ogg;codecs=opus", "speech.ogg"],
    ["audio/wav", "speech.wav"],
    ["audio/mp4", "speech.mp4"],
    ["audio/mpeg", "speech.mp3"],
  ])("uses a provider-compatible filename for %s", async (mime, filename) => {
    const t = fakeTranscriber("spoken answer")

    await transcribeAudio(t, "m", { audio: b64([1, 2, 3]), mime })

    expect(t.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ filename }),
    )
  })

  it("returns null text for empty audio without calling the transcriber", async () => {
    const t = fakeTranscriber("x")
    const out = await transcribeAudio(t, "m", { audio: "", mime: "audio/webm" })
    expect(out).toEqual({ text: null })
    expect(t.transcribe).not.toHaveBeenCalled()
  })

  it("rejects oversized audio without calling the transcriber", async () => {
    const t = fakeTranscriber("x")
    const huge = "A".repeat(12 * 1024 * 1024) // > 8MB decoded
    const out = await transcribeAudio(t, "m", { audio: huge, mime: "audio/webm" })
    expect(out).toEqual({ text: null })
    expect(t.transcribe).not.toHaveBeenCalled()
  })
})

describe("polyTranscribe callable", () => {
  it("routes batch STT through the configured provider and STT model", async () => {
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_BASE_URL = "https://gateway.test/api/llm"
    process.env.AI_PROVIDER = "truefoundry"
    process.env.AI_STT_MODEL = "gateway-stt-model"
    process.env.OPENAI_API_KEY = "legacy-test-key"
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ text: "legacy transcript" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    )
    const transcriber = fakeTranscriber("transcript")
    createTranscriberMock.mockReturnValue(transcriber)

    const result = await polyTranscribe.run({
      auth: { uid: "learner" },
      data: { audio: b64([1, 2, 3]), mime: "audio/webm" },
    } as Parameters<typeof polyTranscribe.run>[0])

    expect(endpointSecrets(polyTranscribe)).toEqual([{ key: "AI_API_KEY" }])
    expect(createTranscriberMock).toHaveBeenCalledWith({
      provider: "truefoundry",
      apiKey: "gateway-test-key",
      baseURL: "https://gateway.test/api/llm",
      metadata: {
        feature: "batch_stt",
        user_id: "learner",
      },
    })
    expect(transcriber.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gateway-stt-model" }),
    )
    expect(result).toEqual({ text: "transcript" })
  })

  it("uses a verified emulator candidate selected by Voice Lab", async () => {
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_PROVIDER = "truefoundry"
    process.env.AI_STT_MODEL = "configured-stt-model"
    process.env.FUNCTIONS_EMULATOR = "true"
    const transcriber = fakeTranscriber("transcript")
    createTranscriberMock.mockReturnValue(transcriber)

    await polyTranscribe.run({
      auth: { uid: "learner" },
      data: {
        audio: b64([1, 2, 3]),
        mime: "audio/webm",
        model: "openai-group/whisper-1",
      },
    } as Parameters<typeof polyTranscribe.run>[0])

    expect(transcriber.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai-group/whisper-1" }),
    )
  })

  it("contains provider configuration failures with safe diagnostics", async () => {
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_PROVIDER = "unsupported"
    const errorLog = vi.spyOn(logger, "error").mockImplementation(() => undefined)

    const result = await polyTranscribe.run({
      data: { audio: "", mime: "audio/webm" },
    } as Parameters<typeof polyTranscribe.run>[0])

    expect(result).toEqual({ text: null })
    expect(errorLog).toHaveBeenCalledWith("polyTranscribe failed", {
      feature: "batch_stt",
      provider: "unknown",
      model: "unknown",
      error: "Error",
    })
  })
})
