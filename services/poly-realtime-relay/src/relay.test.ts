import { EventEmitter } from "node:events"
import { describe, expect, it, vi } from "vitest"
import {
  ConnectionLimiter,
  RELAY_AUDIO_FORMAT,
  RelayProtocolError,
  isAllowedOrigin,
  normalizeGatewayEvent,
  parseBrowserEvent,
  toGatewayAudioAppend,
} from "./protocol.js"
import {
  HmacTicketValidator,
  InMemoryReplayStore,
  signRelayTicket,
  type RelayTicket,
} from "./tickets.js"
import { createGatewayConnectionOptions } from "./truefoundry.js"
import { RelaySession } from "./session.js"

const secret = "a relay signing secret that is long enough for tests"
const origin = "https://app.example.test"
const ticket: RelayTicket = {
  exp: 2_000,
  nonce: "nonce-123",
  model: "openai-main/realtime-preview",
  origin,
}

describe("relay tickets", () => {
  it("accepts a correctly signed ticket exactly once", async () => {
    const signed = signRelayTicket(ticket, secret)
    const validator = new HmacTicketValidator(secret, new InMemoryReplayStore())

    await expect(validator.consume(signed, { origin, now: 1_000 })).resolves.toEqual(ticket)
    await expect(validator.consume(signed, { origin, now: 1_000 })).rejects.toMatchObject({
      code: "ticket_replayed",
    })
  })

  it("rejects an expired ticket before consuming its nonce", async () => {
    const signed = signRelayTicket(ticket, secret)
    const replayStore = new InMemoryReplayStore()
    const validator = new HmacTicketValidator(secret, replayStore)

    await expect(validator.consume(signed, { origin, now: 2_000 })).rejects.toMatchObject({
      code: "ticket_expired",
    })
    await expect(replayStore.has(ticket.nonce, 1_000)).resolves.toBe(false)
  })

  it("rejects a valid ticket from the wrong browser origin", async () => {
    const validator = new HmacTicketValidator(secret, new InMemoryReplayStore())

    await expect(
      validator.consume(signRelayTicket(ticket, secret), {
        origin: "https://attacker.example.test",
        now: 1_000,
      }),
    ).rejects.toMatchObject({ code: "ticket_origin_mismatch" })
  })
})

describe("browser relay protocol", () => {
  it("publishes the PCM16 capture format required by the relay", () => {
    expect(RELAY_AUDIO_FORMAT).toEqual({
      encoding: "pcm16",
      sampleRateHz: 24_000,
      channels: 1,
    })
  })

  it("accepts only a ticket-bearing start event before audio", () => {
    expect(parseBrowserEvent(JSON.stringify({ type: "relay.start", ticket: "signed-ticket" }))).toEqual({
      type: "relay.start",
      ticket: "signed-ticket",
    })
    expect(() => parseBrowserEvent(JSON.stringify({ type: "audio.append", audio: "AA==" }))).toThrow(
      RelayProtocolError,
    )
  })

  it("validates a PCM16 base64 audio chunk and maps it to the gateway event", () => {
    const event = parseBrowserEvent(JSON.stringify({ type: "audio.append", audio: "AA==" }), {
      started: true,
    })

    expect(toGatewayAudioAppend(event)).toEqual({
      type: "input_audio_buffer.append",
      audio: "AA==",
    })
  })

  it("drops unrelated gateway events and normalizes transcript events", () => {
    expect(
      normalizeGatewayEvent({
        type: "conversation.item.input_audio_transcription.delta",
        item_id: "item-1",
        delta: "Hel",
      }),
    ).toEqual({ type: "transcript.delta", itemId: "item-1", text: "Hel" })
    expect(
      normalizeGatewayEvent({
        type: "conversation.item.input_audio_transcription.completed",
        item_id: "item-1",
        transcript: "Hello",
      }),
    ).toEqual({ type: "transcript.completed", itemId: "item-1", text: "Hello" })
    expect(normalizeGatewayEvent({ type: "response.created" })).toBeNull()
  })
})

describe("browser admission", () => {
  it("allows only exact configured origins", () => {
    expect(isAllowedOrigin(origin, new Set([origin]))).toBe(true)
    expect(isAllowedOrigin("https://app.example.test.evil", new Set([origin]))).toBe(false)
    expect(isAllowedOrigin(undefined, new Set([origin]))).toBe(false)
  })

  it("enforces both global and per-origin connection limits", () => {
    const limiter = new ConnectionLimiter({ maxConnections: 2, maxConnectionsPerOrigin: 1 })

    expect(limiter.tryAcquire(origin)).toBe(true)
    expect(limiter.tryAcquire(origin)).toBe(false)
    expect(limiter.tryAcquire("https://second.example.test")).toBe(true)
    expect(limiter.tryAcquire("https://third.example.test")).toBe(false)
    limiter.release(origin)
    expect(limiter.tryAcquire(origin)).toBe(true)
  })
})

describe("TrueFoundry gateway forwarding", () => {
  it("constructs an authenticated realtime URL without exposing credentials to the browser", () => {
    expect(
      createGatewayConnectionOptions({
        baseUrl: "https://gateway.example.test/api/llm",
        apiKey: "gateway-secret",
        model: ticket.model,
      }),
    ).toEqual({
      url: "wss://gateway.example.test/api/llm/v1/realtime?model=openai-main%2Frealtime-preview",
      headers: { Authorization: "Bearer gateway-secret" },
      handshakeTimeoutMs: 15_000,
    })
  })

  it("opens the gateway only after ticket validation and forwards audio and transcripts", async () => {
    const browser = new FakeSocket()
    const gateway = new FakeSocket()
    const consume = vi.fn().mockResolvedValue(ticket)
    const gatewayFactory = vi.fn().mockResolvedValue(gateway)
    const session = new RelaySession({
      browser,
      origin,
      ticketValidator: { consume },
      gatewayFactory,
      idleTimeoutMs: 60_000,
    })

    browser.message(JSON.stringify({ type: "relay.start", ticket: "signed-ticket" }))
    await vi.waitFor(() => expect(gatewayFactory).toHaveBeenCalledWith(ticket.model))
    expect(gateway.sent).toContain(
      JSON.stringify({
        type: "transcription_session.update",
        session: {
          input_audio_format: "pcm16",
          input_audio_transcription: { model: ticket.model },
          turn_detection: { type: "server_vad" },
        },
      }),
    )
    expect(browser.sent).not.toContain(JSON.stringify({ type: "relay.ready" }))
    gateway.message(JSON.stringify({ type: "transcription_session.updated" }))
    expect(browser.sent).toContain(JSON.stringify({ type: "relay.ready" }))
    browser.message(JSON.stringify({ type: "audio.append", audio: "AA==" }))
    gateway.message(
      JSON.stringify({
        type: "conversation.item.input_audio_transcription.delta",
        item_id: "item-1",
        delta: "Hi",
      }),
    )

    expect(consume).toHaveBeenCalledWith("signed-ticket", expect.objectContaining({ origin }))
    expect(gateway.sent).toContain(
      JSON.stringify({ type: "input_audio_buffer.append", audio: "AA==" }),
    )
    expect(browser.sent).toContain(
      JSON.stringify({ type: "transcript.delta", itemId: "item-1", text: "Hi" }),
    )

    session.close()
  })

  it("closes without connecting when a ticket requests an unsupported model", async () => {
    const browser = new FakeSocket()
    const gatewayFactory = vi.fn()
    const session = new RelaySession({
      browser,
      origin,
      ticketValidator: { consume: vi.fn().mockResolvedValue(ticket) },
      gatewayFactory,
      idleTimeoutMs: 60_000,
      allowedModels: new Set(["openai-main/other-model"]),
    })

    browser.message(JSON.stringify({ type: "relay.start", ticket: "signed-ticket" }))
    await vi.waitFor(() =>
      expect(browser.closes).toContainEqual({ code: 1008, reason: "unsupported_model" }),
    )

    expect(gatewayFactory).not.toHaveBeenCalled()
    session.close()
  })

  it("redacts a failed gateway connection before closing the browser session", async () => {
    const browser = new FakeSocket()
    const session = new RelaySession({
      browser,
      origin,
      ticketValidator: { consume: vi.fn().mockResolvedValue(ticket) },
      gatewayFactory: vi.fn().mockRejectedValue(new Error("upstream credential failure")),
      idleTimeoutMs: 60_000,
    })

    browser.message(JSON.stringify({ type: "relay.start", ticket: "signed-ticket" }))
    await vi.waitFor(() =>
      expect(browser.closes).toContainEqual({ code: 1011, reason: "gateway_failure" }),
    )

    session.close()
  })
})

class FakeSocket extends EventEmitter {
  readonly sent: string[] = []
  readonly closes: Array<{ code: number; reason: string }> = []

  send(message: string): void {
    this.sent.push(message)
  }

  close(code = 1000, reason = ""): void {
    this.closes.push({ code, reason })
    this.emit("close")
  }

  message(message: string): void {
    this.emit("message", message)
  }
}
