import { once } from "node:events"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it, vi } from "vitest"
import { parseRelayConfig } from "./config.js"
import { createRelayServer, relayMaxPayloadBytes } from "./server.js"

const servers: Array<ReturnType<typeof createRelayServer>> = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

describe("relay HTTP boundary", () => {
  it("caps WebSocket messages near the configured audio chunk size", () => {
    expect(relayMaxPayloadBytes(32_768)).toBe(65_536)
    expect(relayMaxPayloadBytes(65_536)).toBe(88_406)
  })

  it("exposes a credential-free health endpoint", async () => {
    const server = createRelayServer(
      parseRelayConfig({
        AI_API_KEY: "gateway-secret",
        RELAY_TICKET_SECRET: "a-ticket-secret-with-at-least-32-bytes",
        RELAY_ALLOWED_ORIGINS: "https://app.example.test",
        RELAY_ALLOWED_MODELS: "openai-main/realtime-preview",
        TRUEFOUNDRY_GATEWAY_BASE_URL: "https://gateway.example.test/api/llm",
      }),
      {
        ticketValidator: { consume: vi.fn() },
        gatewayFactory: vi.fn(),
      },
    )
    servers.push(server)
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    const { port } = server.address() as AddressInfo

    const response = await fetch(`http://127.0.0.1:${port}/health`)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ status: "ok" })
  })
})
