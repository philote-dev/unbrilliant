import { defineSecret } from "firebase-functions/params"

export type ProviderId = "truefoundry" | "openai"
export type TextModelRole = "health" | "hint" | "score" | "probe"

export interface ProviderSettings {
  provider: ProviderId
  apiKey: string
  baseURL?: string
  metadata: Record<string, string>
}

export const AI_API_KEY = defineSecret("AI_API_KEY")
export const OPENAI_TTS_API_KEY = defineSecret("OPENAI_TTS_API_KEY")
export const OPENAI_REALTIME_API_KEY = defineSecret("OPENAI_REALTIME_API_KEY")

export const DEFAULT_GATEWAY_BASE_URL =
  "https://tfy.promptlens.trilogy.com/api/llm"
export const DEFAULT_TEXT_MODEL = "openai-group/gpt-5.4-nano"
export const DEFAULT_STT_MODEL = "openai-group/whisper-1"
export const DEFAULT_TTS_MODEL = "gpt-4o-mini-tts"
export const DEFAULT_TTS_VOICE = "alloy"
export const DEFAULT_REALTIME_MODEL = "gpt-4o-transcribe"

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

function resolveProvider(): ProviderId {
  const value = optionalEnv("AI_PROVIDER") ?? "truefoundry"
  if (value !== "truefoundry" && value !== "openai") {
    throw new Error(`Unsupported AI_PROVIDER: ${value}`)
  }
  return value
}

export function resolveProviderSettings(
  apiKey: string,
  metadata: Record<string, string>,
): ProviderSettings {
  const provider = resolveProvider()
  return {
    provider,
    apiKey,
    baseURL:
      optionalEnv("AI_BASE_URL") ??
      (provider === "truefoundry" ? DEFAULT_GATEWAY_BASE_URL : undefined),
    metadata,
  }
}

export function resolveTextModel(role: TextModelRole): string {
  const baseline = optionalEnv("AI_TEXT_MODEL") ?? DEFAULT_TEXT_MODEL
  const overrideName: Partial<Record<TextModelRole, string>> = {
    hint: "AI_HINT_MODEL",
    score: "AI_SCORE_MODEL",
    probe: "AI_PROBE_MODEL",
  }
  const name = overrideName[role]
  return (name && optionalEnv(name)) || baseline
}

export function resolveSttModel(): string {
  return optionalEnv("AI_STT_MODEL") ?? DEFAULT_STT_MODEL
}

export function resolveTtsModel(): string {
  return optionalEnv("AI_TTS_MODEL") ?? DEFAULT_TTS_MODEL
}

export function resolveTtsVoice(): string {
  return optionalEnv("AI_TTS_VOICE") ?? DEFAULT_TTS_VOICE
}

export function resolveRealtimeModel(): string {
  return optionalEnv("OPENAI_REALTIME_MODEL") ?? DEFAULT_REALTIME_MODEL
}
