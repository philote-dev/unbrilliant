export interface RelayConfig {
  apiKey: string
  ticketSecret: string
  gatewayBaseUrl: string
  allowedOrigins: Set<string>
  allowedModels: Set<string>
  maxConnections: number
  maxConnectionsPerOrigin: number
  idleTimeoutMs: number
  maxAudioBytes: number
}

export function parseRelayConfig(env: NodeJS.ProcessEnv): RelayConfig {
  const apiKey = required(env, "AI_API_KEY")
  const ticketSecret = signingSecret(required(env, "RELAY_TICKET_SECRET"))
  const gatewayBaseUrl = secureGatewayUrl(
    required(env, "TRUEFOUNDRY_GATEWAY_BASE_URL"),
  )
  const allowedOrigins = parseOrigins(required(env, "RELAY_ALLOWED_ORIGINS"))
  const allowedModels = parseList(required(env, "RELAY_ALLOWED_MODELS"), "RELAY_ALLOWED_MODELS")
  return {
    apiKey,
    ticketSecret,
    gatewayBaseUrl,
    allowedOrigins,
    allowedModels,
    maxConnections: positiveInteger(env.RELAY_MAX_CONNECTIONS, 20, "RELAY_MAX_CONNECTIONS"),
    maxConnectionsPerOrigin: positiveInteger(
      env.RELAY_MAX_CONNECTIONS_PER_ORIGIN,
      4,
      "RELAY_MAX_CONNECTIONS_PER_ORIGIN",
    ),
    idleTimeoutMs: positiveInteger(env.RELAY_IDLE_TIMEOUT_MS, 60_000, "RELAY_IDLE_TIMEOUT_MS"),
    maxAudioBytes: positiveInteger(env.RELAY_MAX_AUDIO_BYTES, 32_768, "RELAY_MAX_AUDIO_BYTES"),
  }
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim()
  if (!value) throw new Error(`${key} is required`)
  return value
}

function parseList(value: string, key: string): Set<string> {
  const result = new Set(value.split(",").map((entry) => entry.trim()).filter(Boolean))
  if (!result.size) throw new Error(`${key} must contain at least one value`)
  return result
}

function parseOrigins(value: string): Set<string> {
  const origins = parseList(value, "RELAY_ALLOWED_ORIGINS")
  for (const origin of origins) {
    const parsed = new URL(absoluteUrl(origin, "RELAY_ALLOWED_ORIGINS"))
    if (
      parsed.origin !== origin ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("RELAY_ALLOWED_ORIGINS entries must be exact origins")
    }
  }
  return origins
}

function signingSecret(value: string): string {
  if (Buffer.byteLength(value, "utf8") < 32) {
    throw new Error("RELAY_TICKET_SECRET must contain at least 32 bytes")
  }
  return value
}

function secureGatewayUrl(value: string): string {
  const normalized = absoluteUrl(value, "TRUEFOUNDRY_GATEWAY_BASE_URL")
  if (new URL(normalized).protocol !== "https:") {
    throw new Error("TRUEFOUNDRY_GATEWAY_BASE_URL must use HTTPS")
  }
  return normalized
}

function absoluteUrl(value: string, key: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${key} must contain absolute URLs`)
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`${key} must contain HTTP URLs`)
  }
  return url.toString().replace(/\/$/, "")
}

function positiveInteger(
  value: string | undefined,
  fallback: number,
  key: string,
): number {
  if (value === undefined || value === "") return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${key} must be a positive integer`)
  }
  return parsed
}
