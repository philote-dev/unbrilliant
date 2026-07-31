export type BrowserRelayEvent =
  | { type: "relay.start"; ticket: string }
  | { type: "audio.append"; audio: string }

export const RELAY_AUDIO_FORMAT = {
  encoding: "pcm16",
  sampleRateHz: 24_000,
  channels: 1,
} as const

export type GatewayAudioAppendEvent = {
  type: "input_audio_buffer.append"
  audio: string
}

export type BrowserTranscriptEvent =
  | { type: "relay.ready" }
  | { type: "transcript.delta"; itemId: string; text: string }
  | { type: "transcript.completed"; itemId: string; text: string }

export class RelayProtocolError extends Error {
  constructor(
    readonly code: "invalid_message" | "start_required" | "invalid_audio",
  ) {
    super(code)
    this.name = "RelayProtocolError"
  }
}

export function parseBrowserEvent(
  raw: string,
  options: { started?: boolean; maxAudioBytes?: number } = {},
): BrowserRelayEvent {
  let event: unknown
  try {
    event = JSON.parse(raw)
  } catch {
    throw new RelayProtocolError("invalid_message")
  }

  if (!event || typeof event !== "object") throw new RelayProtocolError("invalid_message")
  const candidate = event as Record<string, unknown>
  if (!options.started) {
    if (
      candidate.type !== "relay.start" ||
      typeof candidate.ticket !== "string" ||
      !candidate.ticket
    ) {
      throw new RelayProtocolError("start_required")
    }
    return { type: "relay.start", ticket: candidate.ticket }
  }

  if (candidate.type !== "audio.append" || typeof candidate.audio !== "string") {
    throw new RelayProtocolError("invalid_message")
  }
  const maxAudioBytes = options.maxAudioBytes ?? 32_768
  if (!isBase64(candidate.audio) || Buffer.from(candidate.audio, "base64").byteLength > maxAudioBytes) {
    throw new RelayProtocolError("invalid_audio")
  }
  return { type: "audio.append", audio: candidate.audio }
}

export function toGatewayAudioAppend(event: BrowserRelayEvent): GatewayAudioAppendEvent {
  if (event.type !== "audio.append") throw new RelayProtocolError("invalid_message")
  return { type: "input_audio_buffer.append", audio: event.audio }
}

export function toGatewayTranscriptionSessionUpdate(model: string) {
  return {
    type: "transcription_session.update",
    session: {
      input_audio_format: "pcm16",
      input_audio_transcription: { model },
      turn_detection: { type: "server_vad" },
    },
  } as const
}

export function normalizeGatewayEvent(event: unknown): BrowserTranscriptEvent | null {
  if (!event || typeof event !== "object") return null
  const candidate = event as Record<string, unknown>
  if (candidate.type === "transcription_session.updated") {
    return { type: "relay.ready" }
  }
  if (
    candidate.type === "conversation.item.input_audio_transcription.delta" &&
    typeof candidate.item_id === "string" &&
    typeof candidate.delta === "string"
  ) {
    return { type: "transcript.delta", itemId: candidate.item_id, text: candidate.delta }
  }
  if (
    candidate.type === "conversation.item.input_audio_transcription.completed" &&
    typeof candidate.item_id === "string" &&
    typeof candidate.transcript === "string"
  ) {
    return { type: "transcript.completed", itemId: candidate.item_id, text: candidate.transcript }
  }
  return null
}

export function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  return origin !== undefined && allowedOrigins.has(origin)
}

export class ConnectionLimiter {
  private total = 0
  private readonly perOrigin = new Map<string, number>()

  constructor(
    private readonly limits: {
      maxConnections: number
      maxConnectionsPerOrigin: number
    },
  ) {}

  tryAcquire(origin: string): boolean {
    const originConnections = this.perOrigin.get(origin) ?? 0
    if (
      this.total >= this.limits.maxConnections ||
      originConnections >= this.limits.maxConnectionsPerOrigin
    ) {
      return false
    }
    this.total += 1
    this.perOrigin.set(origin, originConnections + 1)
    return true
  }

  release(origin: string): void {
    const originConnections = this.perOrigin.get(origin)
    if (!originConnections) return
    this.total -= 1
    if (originConnections === 1) this.perOrigin.delete(origin)
    else this.perOrigin.set(origin, originConnections - 1)
  }
}

function isBase64(value: string): boolean {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return false
  try {
    return Buffer.from(value, "base64").toString("base64") === value
  } catch {
    return false
  }
}
