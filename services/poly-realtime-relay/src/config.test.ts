import { describe, expect, it } from "vitest"
import { parseRelayConfig } from "./config.js"

const env = {
  AI_API_KEY: "gateway-secret",
  RELAY_TICKET_SECRET: "a-ticket-secret-with-at-least-32-bytes",
  RELAY_ALLOWED_ORIGINS: "https://app.example.test,https://preview.example.test",
  RELAY_ALLOWED_MODELS: "openai-main/realtime-preview",
  TRUEFOUNDRY_GATEWAY_BASE_URL: "https://gateway.example.test/api/llm",
}

describe("parseRelayConfig", () => {
  it("requires an explicit gateway, ticket secret, origins, and allowed models", () => {
    expect(parseRelayConfig(env)).toMatchObject({
      gatewayBaseUrl: "https://gateway.example.test/api/llm",
      allowedOrigins: new Set(["https://app.example.test", "https://preview.example.test"]),
      allowedModels: new Set(["openai-main/realtime-preview"]),
      maxConnections: 20,
      maxConnectionsPerOrigin: 4,
      idleTimeoutMs: 60_000,
    })
  })

  it("rejects a configured origin with a path", () => {
    expect(() =>
      parseRelayConfig({ ...env, RELAY_ALLOWED_ORIGINS: "https://app.example.test/anything" }),
    ).toThrow("RELAY_ALLOWED_ORIGINS")
  })

  it("rejects weak signing secrets and plaintext gateway URLs", () => {
    expect(() =>
      parseRelayConfig({ ...env, RELAY_TICKET_SECRET: "too-short" }),
    ).toThrow("RELAY_TICKET_SECRET")
    expect(() =>
      parseRelayConfig({
        ...env,
        TRUEFOUNDRY_GATEWAY_BASE_URL: "http://gateway.example.test/api/llm",
      }),
    ).toThrow("TRUEFOUNDRY_GATEWAY_BASE_URL")
  })
})
