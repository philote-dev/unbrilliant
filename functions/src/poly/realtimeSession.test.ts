import { createHmac } from "node:crypto"
import { afterEach, describe, expect, it } from "vitest"
import {
  createRealtimeSession,
  polyRealtimeSession,
  signRelayTicket,
} from "./realtimeSession"
import * as functionsIndex from "../index"

const signingSecret = "a relay signing secret that is long enough for tests"

const originalEnv = {
  AI_REALTIME_MODEL: process.env.AI_REALTIME_MODEL,
  RELAY_ALLOWED_MODELS: process.env.RELAY_ALLOWED_MODELS,
  RELAY_ALLOWED_ORIGINS: process.env.RELAY_ALLOWED_ORIGINS,
  RELAY_TICKET_SECRET: process.env.RELAY_TICKET_SECRET,
  REALTIME_RELAY_URL: process.env.REALTIME_RELAY_URL,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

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

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >
}

describe("relay ticket signing", () => {
  it("creates the relay-compatible HS256 compact JWS with only approved claims", () => {
    const ticket = signRelayTicket(
      {
        exp: 1_700_000_060_000,
        nonce: "nonce-123",
        model: "openai-group/realtime",
        origin: "http://localhost:5173",
      },
      "shared-secret",
    )
    const [header, payload, signature] = ticket.split(".")

    expect(decodePart(header)).toEqual({ alg: "HS256", typ: "JWT" })
    expect(decodePart(payload)).toEqual({
      exp: 1_700_000_060_000,
      nonce: "nonce-123",
      model: "openai-group/realtime",
      origin: "http://localhost:5173",
    })
    expect(signature).toBe(
      createHmac("sha256", "shared-secret")
        .update(`${header}.${payload}`)
        .digest("base64url"),
    )
  })

  it("issues a short-lived session for one allowed origin and model", () => {
    const result = createRealtimeSession(
      {
        origin: "http://localhost:5173",
        requestedModel: "openai-group/realtime",
      },
      {
        relayUrl: "wss://relay.example/realtime",
        ticketSecret: signingSecret,
        allowedOrigins: new Set(["http://localhost:5173"]),
        allowedModels: new Set(["openai-group/realtime"]),
        defaultModel: "openai-group/realtime",
        ttlMs: 60_000,
      },
      {
        now: () => 1_700_000_000_000,
        nonce: () => "nonce-123",
      },
    )

    expect(result).toMatchObject({
      relayUrl: "wss://relay.example/realtime",
      expiresAt: 1_700_000_060_000,
      model: "openai-group/realtime",
    })
    expect(Object.keys(result).sort()).toEqual([
      "expiresAt",
      "model",
      "relayUrl",
      "ticket",
    ])
  })

  it("rejects origins and models outside the configured allowlists", () => {
    const config = {
      relayUrl: "wss://relay.example/realtime",
      ticketSecret: signingSecret,
      allowedOrigins: new Set(["http://localhost:5173"]),
      allowedModels: new Set(["openai-group/realtime"]),
      defaultModel: "openai-group/realtime",
      ttlMs: 60_000,
    }

    expect(() =>
      createRealtimeSession(
        {
          origin: "https://attacker.example",
          requestedModel: "openai-group/realtime",
        },
        config,
      ),
    ).toThrow("origin_not_allowed")
    expect(() =>
      createRealtimeSession(
        {
          origin: "http://localhost:5173",
          requestedModel: "unknown/model",
        },
        config,
      ),
    ).toThrow("model_not_allowed")
  })

  it("requires an explicitly configured model when none is requested", () => {
    expect(() =>
      createRealtimeSession(
        {
          origin: "http://localhost:5173",
        },
        {
          relayUrl: "wss://relay.example/realtime",
          ticketSecret: signingSecret,
          allowedOrigins: new Set(["http://localhost:5173"]),
          allowedModels: new Set(["openai-group/realtime"]),
          defaultModel: null,
          ttlMs: 60_000,
        },
      ),
    ).toThrow("invalid_config")
  })

  it("rejects a relay signing secret shorter than 32 bytes", () => {
    expect(() =>
      createRealtimeSession(
        {
          origin: "http://localhost:5173",
          requestedModel: "openai-group/realtime",
        },
        {
          relayUrl: "wss://relay.example/realtime",
          ticketSecret: "too-short",
          allowedOrigins: new Set(["http://localhost:5173"]),
          allowedModels: new Set(["openai-group/realtime"]),
          defaultModel: "openai-group/realtime",
          ttlMs: 60_000,
        },
      ),
    ).toThrow("invalid_config")
  })
})

describe("polyRealtimeSession callable", () => {
  it("is exported and binds only the relay signing secret", () => {
    expect(functionsIndex.polyRealtimeSession).toBe(polyRealtimeSession)
    expect(endpointSecrets(polyRealtimeSession)).toEqual([
      { key: "RELAY_TICKET_SECRET" },
    ])
  })

  it("requires an authenticated caller", async () => {
    await expect(
      polyRealtimeSession.run({
        data: { model: "openai-group/realtime" },
        rawRequest: { headers: { origin: "http://localhost:5173" } },
      } as Parameters<typeof polyRealtimeSession.run>[0]),
    ).rejects.toMatchObject({ code: "unauthenticated" })
  })

  it("uses the request origin and selected allowlisted model without returning credentials", async () => {
    process.env.REALTIME_RELAY_URL = "wss://relay.example/realtime"
    process.env.RELAY_ALLOWED_ORIGINS = "http://localhost:5173"
    process.env.RELAY_ALLOWED_MODELS = "openai-group/realtime"
    process.env.AI_REALTIME_MODEL = "openai-group/realtime"
    process.env.RELAY_TICKET_SECRET = signingSecret

    const result = await polyRealtimeSession.run({
      auth: { uid: "learner" },
      data: { model: "openai-group/realtime" },
      rawRequest: { headers: { origin: "http://localhost:5173" } },
    } as Parameters<typeof polyRealtimeSession.run>[0])

    expect(result.relayUrl).toBe("wss://relay.example/realtime")
    expect(result.model).toBe("openai-group/realtime")
    expect(result.ticket).not.toContain(signingSecret)
    expect(JSON.stringify(result)).not.toContain("AI_API_KEY")
    const payload = decodePart(result.ticket.split(".")[1])
    expect(payload).toMatchObject({
      model: "openai-group/realtime",
      origin: "http://localhost:5173",
    })
    expect(Object.keys(payload).sort()).toEqual(["exp", "model", "nonce", "origin"])
  })
})
