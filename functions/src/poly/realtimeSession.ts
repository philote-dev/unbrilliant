import { createHmac, randomBytes } from "node:crypto"
import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import {
  RELAY_TICKET_SECRET,
  resolveRealtimeRelaySettings,
  type RealtimeRelaySettings,
} from "../modelConfig"

export interface RelayTicket {
  exp: number
  nonce: string
  model: string
  origin: string
}

export interface RealtimeSessionRequest {
  model?: string
}

export interface RealtimeSessionResponse {
  relayUrl: string
  ticket: string
  expiresAt: number
  model: string
}

interface SessionDependencies {
  now(): number
  nonce(): string
}

class RealtimeSessionIssueError extends Error {
  constructor(readonly reason: "origin_not_allowed" | "model_not_allowed" | "invalid_config") {
    super(reason)
    this.name = "RealtimeSessionIssueError"
  }
}

const defaultDependencies: SessionDependencies = {
  now: Date.now,
  nonce: () => randomBytes(24).toString("base64url"),
}

export function signRelayTicket(ticket: RelayTicket, secret: string): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url")
  const payload = Buffer.from(JSON.stringify(ticket)).toString("base64url")
  const signature = createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url")
  return `${header}.${payload}.${signature}`
}

export function createRealtimeSession(
  input: { origin: string | undefined; requestedModel?: string },
  config: RealtimeRelaySettings & { ticketSecret: string },
  dependencies: SessionDependencies = defaultDependencies,
): RealtimeSessionResponse {
  if (
    Buffer.byteLength(config.ticketSecret, "utf8") < 32 ||
    !/^wss?:\/\//.test(config.relayUrl) ||
    config.allowedOrigins.size === 0 ||
    config.allowedModels.size === 0
  ) {
    throw new RealtimeSessionIssueError("invalid_config")
  }
  if (!input.origin || !config.allowedOrigins.has(input.origin)) {
    throw new RealtimeSessionIssueError("origin_not_allowed")
  }
  const model = input.requestedModel?.trim() || config.defaultModel
  if (!model) {
    throw new RealtimeSessionIssueError("invalid_config")
  }
  if (!config.allowedModels.has(model)) {
    throw new RealtimeSessionIssueError("model_not_allowed")
  }

  const expiresAt = dependencies.now() + config.ttlMs
  const ticket = signRelayTicket(
    {
      exp: expiresAt,
      nonce: dependencies.nonce(),
      model,
      origin: input.origin,
    },
    config.ticketSecret,
  )
  return {
    relayUrl: config.relayUrl,
    ticket,
    expiresAt,
    model,
  }
}

export const polyRealtimeSession = onCall(
  { secrets: [RELAY_TICKET_SECRET] },
  async (request): Promise<RealtimeSessionResponse> => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in before starting live voice")
    }
    const originHeader = request.rawRequest?.headers.origin
    const origin =
      typeof originHeader === "string" ? originHeader : originHeader?.[0]
    try {
      return createRealtimeSession(
        {
          origin,
          requestedModel: (request.data as RealtimeSessionRequest | undefined)?.model,
        },
        {
          ...resolveRealtimeRelaySettings(),
          ticketSecret: RELAY_TICKET_SECRET.value(),
        },
      )
    } catch (error) {
      const reason =
        error instanceof RealtimeSessionIssueError
          ? error.reason
          : "invalid_config"
      logger.error("polyRealtimeSession failed", {
        feature: "realtime_session",
        model:
          (request.data as RealtimeSessionRequest | undefined)?.model ??
          "configured_default",
        error:
          error instanceof Error ? error.name : "unknown",
        reason,
      })
      if (reason === "origin_not_allowed") {
        throw new HttpsError("permission-denied", "Origin is not allowed")
      }
      if (reason === "model_not_allowed") {
        throw new HttpsError("invalid-argument", "Realtime model is not allowed")
      }
      throw new HttpsError("unavailable", "Realtime voice is unavailable")
    }
  },
)
