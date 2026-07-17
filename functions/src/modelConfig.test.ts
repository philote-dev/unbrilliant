import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  AI_API_KEY,
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_STT_MODEL,
  DEFAULT_TEXT_MODEL,
  OPENAI_REALTIME_API_KEY,
  OPENAI_TTS_API_KEY,
  resolveProviderSettings,
  resolveRealtimeModel,
  resolveSttModel,
  resolveTextModel,
  resolveTtsModel,
  resolveTtsVoice,
} from "./modelConfig"

const ENV_KEYS = [
  "AI_PROVIDER",
  "AI_BASE_URL",
  "AI_TEXT_MODEL",
  "AI_HINT_MODEL",
  "AI_SCORE_MODEL",
  "AI_PROBE_MODEL",
  "AI_TTS_MODEL",
  "AI_STT_MODEL",
  "AI_TTS_VOICE",
  "OPENAI_REALTIME_MODEL",
] as const

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key]
}

beforeEach(clearEnv)
afterEach(clearEnv)

describe("modelConfig", () => {
  it("uses provider-neutral secret names", () => {
    expect(AI_API_KEY.name).toBe("AI_API_KEY")
    expect(OPENAI_TTS_API_KEY.name).toBe("OPENAI_TTS_API_KEY")
    expect(OPENAI_REALTIME_API_KEY.name).toBe("OPENAI_REALTIME_API_KEY")
  })

  it("defaults the first migration to TrueFoundry", () => {
    expect(resolveProviderSettings("secret", { feature: "hint" })).toEqual({
      provider: "truefoundry",
      apiKey: "secret",
      baseURL: DEFAULT_GATEWAY_BASE_URL,
      metadata: { feature: "hint" },
    })
  })

  it("allows a direct compatible provider without a base URL", () => {
    process.env.AI_PROVIDER = "openai"
    expect(resolveProviderSettings("secret", { feature: "score" })).toEqual({
      provider: "openai",
      apiKey: "secret",
      baseURL: undefined,
      metadata: { feature: "score" },
    })
  })

  it("rejects an unsupported provider ID", () => {
    process.env.AI_PROVIDER = "unknown"
    expect(() => resolveProviderSettings("secret", {})).toThrow("Unsupported AI_PROVIDER")
  })

  it("uses one baseline text model with optional role overrides", () => {
    expect(resolveTextModel("health")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("hint")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("score")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("probe")).toBe(DEFAULT_TEXT_MODEL)

    process.env.AI_TEXT_MODEL = "baseline"
    process.env.AI_SCORE_MODEL = "stronger-score-model"
    expect(resolveTextModel("hint")).toBe("baseline")
    expect(resolveTextModel("score")).toBe("stronger-score-model")
  })

  it("resolves audio and Realtime defaults and overrides", () => {
    expect(resolveSttModel()).toBe(DEFAULT_STT_MODEL)
    expect(resolveTtsModel()).toBe("gpt-4o-mini-tts")
    expect(resolveTtsVoice()).toBe("alloy")
    expect(resolveRealtimeModel()).toBe("gpt-4o-transcribe")

    process.env.AI_STT_MODEL = "stt-override"
    process.env.AI_TTS_MODEL = "tts-override"
    process.env.AI_TTS_VOICE = "coral"
    process.env.OPENAI_REALTIME_MODEL = "realtime-override"
    expect(resolveSttModel()).toBe("stt-override")
    expect(resolveTtsModel()).toBe("tts-override")
    expect(resolveTtsVoice()).toBe("coral")
    expect(resolveRealtimeModel()).toBe("realtime-override")
  })
})
