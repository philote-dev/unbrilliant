import { describe, expect, it, vi } from "vitest"
import {
  accumulateTranscript,
  createRealtimeTranscriber,
  emptyTranscript,
  float32ToPcm16Base64,
  fullTranscript,
  transcriptText,
} from "./realtimeTranscriber"

const delta = (itemId: string, text: string) => ({
  type: "transcript.delta",
  itemId,
  text,
})
const completed = (itemId: string, transcript: string) => ({
  type: "transcript.completed",
  itemId,
  text: transcript,
})

describe("accumulateTranscript", () => {
  it("appends deltas within an item without inserting spaces", () => {
    let s = emptyTranscript
    s = accumulateTranscript(s, delta("a", "Hel"))
    s = accumulateTranscript(s, delta("a", "lo"))
    expect(transcriptText(s).interimText).toBe("Hello")
    expect(transcriptText(s).finalText).toBe("")
  })

  it("promotes an item to final on completed and clears its interim", () => {
    let s = emptyTranscript
    s = accumulateTranscript(s, delta("a", "Hi"))
    s = accumulateTranscript(s, completed("a", "Hi there"))
    expect(transcriptText(s).finalText).toBe("Hi there")
    expect(transcriptText(s).interimText).toBe("")
    expect(fullTranscript(s)).toBe("Hi there")
  })

  it("joins multiple segments with a space, final before interim", () => {
    let s = emptyTranscript
    s = accumulateTranscript(s, completed("a", "first"))
    s = accumulateTranscript(s, delta("b", "second"))
    expect(transcriptText(s).finalText).toBe("first")
    expect(transcriptText(s).interimText).toBe("second")
    expect(fullTranscript(s)).toBe("first second")
  })

  it("falls back to accumulated deltas when completed has no transcript", () => {
    let s = emptyTranscript
    s = accumulateTranscript(s, delta("a", "partial"))
    s = accumulateTranscript(s, {
      type: "transcript.completed",
      itemId: "a",
      text: "",
    })
    expect(transcriptText(s).finalText).toBe("partial")
  })

  it("ignores unrelated events", () => {
    const s = accumulateTranscript(emptyTranscript, { type: "some.other.event" })
    expect(s).toEqual(emptyTranscript)
  })
})

describe("PCM16 framing", () => {
  it("converts float samples to signed little-endian PCM16 base64", () => {
    const encoded = float32ToPcm16Base64(
      new Float32Array([-1, -0.5, 0, 0.5, 1]),
    )
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
    const values = new Int16Array(bytes.buffer)

    expect([...values]).toEqual([-32768, -16384, 0, 16384, 32767])
  })
})

class FakeSocket {
  readyState = 0
  sent: string[] = []
  close = vi.fn(() => {
    this.readyState = 3
  })
  private readonly listeners = new Map<string, Array<(event: Event) => void>>()

  addEventListener(type: string, listener: (event: Event) => void) {
    const current = this.listeners.get(type) ?? []
    current.push(listener)
    this.listeners.set(type, current)
  }

  send(value: string) {
    this.sent.push(value)
  }

  listenerCount(type: string) {
    return this.listeners.get(type)?.length ?? 0
  }

  emit(type: string, event: Event = new Event(type)) {
    if (type === "open") this.readyState = 1
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

describe("relay realtime transport", () => {
  it("acquires a session, authorizes first, then frames microphone chunks", async () => {
    const socket = new FakeSocket()
    let emitAudio: ((samples: Float32Array) => void) | undefined
    const audioSource = {
      start: vi.fn(async (onSamples: (samples: Float32Array) => void) => {
        emitAudio = onSamples
      }),
      stop: vi.fn(),
    }
    const getSession = vi.fn().mockResolvedValue({
      relayUrl: "wss://relay.example/realtime",
      ticket: "header.payload.signature",
      expiresAt: Date.now() + 60_000,
      model: "openai-group/realtime",
    })
    const transcriber = createRealtimeTranscriber({
      getSession,
      onUpdate: vi.fn(),
      createSocket: () => socket,
      createAudioSource: () => audioSource,
    })

    const started = transcriber.start()
    await vi.waitFor(() => expect(getSession).toHaveBeenCalledTimes(1))
    expect(audioSource.start).not.toHaveBeenCalled()
    socket.emit("open")
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
    expect(JSON.parse(socket.sent[0])).toEqual({
      type: "relay.start",
      ticket: "header.payload.signature",
    })
    expect(audioSource.start).not.toHaveBeenCalled()
    socket.emit(
      "message",
      new MessageEvent("message", {
        data: JSON.stringify({ type: "relay.ready" }),
      }),
    )
    await started

    expect(audioSource.start).toHaveBeenCalledTimes(1)
    emitAudio?.(new Float32Array([0.25, -0.25]))
    expect(JSON.parse(socket.sent[1])).toMatchObject({
      type: "audio.append",
      audio: expect.any(String),
    })
  })

  it("preserves relay transcript ordering and reports unexpected closure", async () => {
    const socket = new FakeSocket()
    const onUpdate = vi.fn()
    const onError = vi.fn()
    const transcriber = createRealtimeTranscriber({
      getSession: vi.fn().mockResolvedValue({
        relayUrl: "wss://relay.example/realtime",
        ticket: "ticket",
        expiresAt: Date.now() + 60_000,
        model: "openai-group/realtime",
      }),
      onUpdate,
      onError,
      createSocket: () => socket,
      createAudioSource: () => ({
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
      }),
    })

    const started = transcriber.start()
    await vi.waitFor(() => expect(socket.readyState).toBe(0))
    socket.emit("open")
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
    socket.emit(
      "message",
      new MessageEvent("message", {
        data: JSON.stringify({ type: "relay.ready" }),
      }),
    )
    await started
    socket.emit(
      "message",
      new MessageEvent("message", {
        data: JSON.stringify(delta("a", "Hello")),
      }),
    )
    socket.emit(
      "message",
      new MessageEvent("message", {
        data: JSON.stringify(completed("a", "Hello there")),
      }),
    )

    expect(onUpdate).toHaveBeenLastCalledWith({
      finalText: "Hello there",
      interimText: "",
    })
    socket.emit(
      "close",
      new CloseEvent("close", { code: 1011, reason: "gateway_failure" }),
    )
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it("cancels the audio source and socket without reporting a fallback error", async () => {
    const socket = new FakeSocket()
    const onError = vi.fn()
    const audioSource = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(),
    }
    const transcriber = createRealtimeTranscriber({
      getSession: vi.fn().mockResolvedValue({
        relayUrl: "wss://relay.example/realtime",
        ticket: "ticket",
        expiresAt: Date.now() + 60_000,
        model: "openai-group/realtime",
      }),
      onUpdate: vi.fn(),
      onError,
      createSocket: () => socket,
      createAudioSource: () => audioSource,
    })

    const started = transcriber.start()
    await vi.waitFor(() => expect(socket.listenerCount("open")).toBe(1))
    socket.emit("open")
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
    socket.emit(
      "message",
      new MessageEvent("message", {
        data: JSON.stringify({ type: "relay.ready" }),
      }),
    )
    await started
    transcriber.stop()
    socket.emit("close", new CloseEvent("close", { code: 1000 }))

    expect(audioSource.stop).toHaveBeenCalledTimes(1)
    expect(socket.close).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
  })
})
