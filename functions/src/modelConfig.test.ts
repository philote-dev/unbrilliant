import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  AI_API_KEY,
  DEFAULT_DIRECT_STT_MODEL,
  DEFAULT_DIRECT_TEXT_MODEL,
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_HINT_MODEL,
  DEFAULT_PROBE_MODEL,
  DEFAULT_SCORE_MODEL,
  DEFAULT_STT_MODEL,
  DEFAULT_TEXT_MODEL,
  RELAY_TICKET_SECRET,
  resolveProviderSettings,
  resolveRealtimeRelaySettings,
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
  "AI_REALTIME_MODEL",
  "REALTIME_RELAY_URL",
  "RELAY_ALLOWED_MODELS",
  "RELAY_ALLOWED_ORIGINS",
  "RELAY_TICKET_TTL_MS",
] as const

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key]
}

beforeEach(clearEnv)
afterEach(clearEnv)

describe("modelConfig", () => {
  it("uses provider-neutral secret names", () => {
    expect(AI_API_KEY.name).toBe("AI_API_KEY")
    expect(RELAY_TICKET_SECRET.name).toBe("RELAY_TICKET_SECRET")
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

  it("uses calibrated role defaults with baseline and role overrides", () => {
    expect(resolveTextModel("health")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("hint")).toBe(DEFAULT_HINT_MODEL)
    expect(resolveTextModel("score")).toBe(DEFAULT_SCORE_MODEL)
    expect(resolveTextModel("probe")).toBe(DEFAULT_PROBE_MODEL)

    process.env.AI_TEXT_MODEL = "baseline"
    process.env.AI_SCORE_MODEL = "stronger-score-model"
    expect(resolveTextModel("hint")).toBe("baseline")
    expect(resolveTextModel("probe")).toBe("baseline")
    expect(resolveTextModel("score")).toBe("stronger-score-model")
  })

  it("keeps direct-provider defaults on a directly available model", () => {
    process.env.AI_PROVIDER = "openai"

    expect(resolveTextModel("hint")).toBe(DEFAULT_DIRECT_TEXT_MODEL)
    expect(resolveTextModel("score")).toBe(DEFAULT_DIRECT_TEXT_MODEL)
    expect(resolveTextModel("probe")).toBe(DEFAULT_DIRECT_TEXT_MODEL)
    expect(resolveSttModel()).toBe(DEFAULT_DIRECT_STT_MODEL)
  })

  it("requires an explicit verified TTS model and resolves other audio settings", () => {
    expect(resolveSttModel()).toBe(DEFAULT_STT_MODEL)
    expect(resolveTtsModel()).toBeNull()
    expect(resolveTtsVoice()).toBe("alloy")
    expect(resolveRealtimeModel()).toBeNull()

    process.env.AI_STT_MODEL = "stt-override"
    process.env.AI_TTS_MODEL = "tts-override"
    process.env.AI_TTS_VOICE = "coral"
    process.env.AI_REALTIME_MODEL = "realtime-override"
    expect(resolveSttModel()).toBe("stt-override")
    expect(resolveTtsModel()).toBe("tts-override")
    expect(resolveTtsVoice()).toBe("coral")
    expect(resolveRealtimeModel()).toBe("realtime-override")
  })

  it("resolves the relay URL, allowlists, and bounded ticket lifetime", () => {
    process.env.REALTIME_RELAY_URL = "wss://relay.example/realtime"
    process.env.RELAY_ALLOWED_MODELS =
      "openai-group/realtime, openai-group/realtime-alt"
    process.env.RELAY_ALLOWED_ORIGINS =
      "http://localhost:5173, https://willow.example"
    process.env.RELAY_TICKET_TTL_MS = "90000"

    expect(resolveRealtimeRelaySettings()).toEqual({
      relayUrl: "wss://relay.example/realtime",
      allowedModels: new Set([
        "openai-group/realtime",
        "openai-group/realtime-alt",
      ]),
      allowedOrigins: new Set([
        "http://localhost:5173",
        "https://willow.example",
      ]),
      defaultModel: null,
      ttlMs: 90_000,
    })
  })
})
