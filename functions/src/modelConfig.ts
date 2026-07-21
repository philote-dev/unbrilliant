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
export const RELAY_TICKET_SECRET = defineSecret("RELAY_TICKET_SECRET")

export const DEFAULT_GATEWAY_BASE_URL =
  "https://tfy.promptlens.trilogy.com/api/llm"
export const DEFAULT_TEXT_MODEL = "openai-group/gpt-5.4-nano"
export const DEFAULT_DIRECT_TEXT_MODEL = "gpt-5.4-nano"
export const DEFAULT_HINT_MODEL = "aws-bedrock/qwen.qwen3-32b-v1-0"
export const DEFAULT_SCORE_MODEL = "openai-group/gpt-5.4-mini"
export const DEFAULT_PROBE_MODEL = "openai-group/gpt-5.4-mini"
export const DEFAULT_STT_MODEL = "openai-group/whisper-1"
export const DEFAULT_DIRECT_STT_MODEL = "whisper-1"
export const DEFAULT_TTS_VOICE = "alloy"
export const DEFAULT_RELAY_TICKET_TTL_MS = 60_000

export interface RealtimeRelaySettings {
  relayUrl: string
  allowedModels: Set<string>
  allowedOrigins: Set<string>
  defaultModel: string | null
  ttlMs: number
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

function csvEnv(name: string): Set<string> {
  return new Set(
    (optionalEnv(name) ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  )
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
  const baseline = optionalEnv("AI_TEXT_MODEL")
  const gatewayDefaults: Record<TextModelRole, string> = {
    health: DEFAULT_TEXT_MODEL,
    hint: DEFAULT_HINT_MODEL,
    score: DEFAULT_SCORE_MODEL,
    probe: DEFAULT_PROBE_MODEL,
  }
  const roleDefault =
    resolveProvider() === "truefoundry" ? gatewayDefaults[role] : DEFAULT_DIRECT_TEXT_MODEL
  const overrideName: Partial<Record<TextModelRole, string>> = {
    hint: "AI_HINT_MODEL",
    score: "AI_SCORE_MODEL",
    probe: "AI_PROBE_MODEL",
  }
  const name = overrideName[role]
  return (name && optionalEnv(name)) || baseline || roleDefault
}

export function resolveSttModel(): string {
  return (
    optionalEnv("AI_STT_MODEL") ??
    (resolveProvider() === "truefoundry"
      ? DEFAULT_STT_MODEL
      : DEFAULT_DIRECT_STT_MODEL)
  )
}

export function resolveTtsModel(): string | null {
  return optionalEnv("AI_TTS_MODEL") ?? null
}

export function resolveTtsVoice(): string {
  return optionalEnv("AI_TTS_VOICE") ?? DEFAULT_TTS_VOICE
}

export function resolveRealtimeModel(): string | null {
  return optionalEnv("AI_REALTIME_MODEL") ?? null
}

export function resolveRealtimeRelaySettings(): RealtimeRelaySettings {
  const configuredTtl = Number(optionalEnv("RELAY_TICKET_TTL_MS"))
  const ttlMs =
    Number.isSafeInteger(configuredTtl) &&
    configuredTtl >= 10_000 &&
    configuredTtl <= 300_000
      ? configuredTtl
      : DEFAULT_RELAY_TICKET_TTL_MS
  return {
    relayUrl: optionalEnv("REALTIME_RELAY_URL") ?? "",
    allowedModels: csvEnv("RELAY_ALLOWED_MODELS"),
    allowedOrigins: csvEnv("RELAY_ALLOWED_ORIGINS"),
    defaultModel: resolveRealtimeModel(),
    ttlMs,
  }
}
