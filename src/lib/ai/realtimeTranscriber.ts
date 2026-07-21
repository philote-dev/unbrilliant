import type { RealtimeSessionResponse } from "@/lib/ai/polyClient"

const DELTA = "transcript.delta"
const COMPLETED = "transcript.completed"
const RELAY_SAMPLE_RATE_HZ = 24_000
const SOCKET_OPEN = 1

export interface RealtimeEvent {
  type: string
  itemId?: string
  text?: string
}

export interface TranscriptState {
  order: string[]
  interim: Record<string, string>
  final: Record<string, string>
}

export const emptyTranscript: TranscriptState = { order: [], interim: {}, final: {} }

/**
 * Fold one neutral relay event into transcript state. Deltas append within an
 * item without inserting spaces. A completed event promotes the item to final.
 */
export function accumulateTranscript(
  state: TranscriptState,
  event: RealtimeEvent,
): TranscriptState {
  if (event.type !== DELTA && event.type !== COMPLETED) return state
  const id = event.itemId ?? "default"
  const order = state.order.includes(id) ? state.order : [...state.order, id]

  if (event.type === DELTA) {
    return {
      order,
      final: state.final,
      interim: {
        ...state.interim,
        [id]: (state.interim[id] ?? "") + (event.text ?? ""),
      },
    }
  }

  const transcript = event.text || state.interim[id] || ""
  const interim = { ...state.interim }
  delete interim[id]
  return { order, interim, final: { ...state.final, [id]: transcript } }
}

export function transcriptText(state: TranscriptState): {
  finalText: string
  interimText: string
} {
  const finalText = state.order.map((id) => state.final[id]).filter(Boolean).join(" ")
  const interimText = state.order.map((id) => state.interim[id]).filter(Boolean).join(" ")
  return { finalText, interimText }
}

export function fullTranscript(state: TranscriptState): string {
  const { finalText, interimText } = transcriptText(state)
  return [finalText, interimText].filter(Boolean).join(" ").trim()
}

export interface RealtimeTranscriber {
  start(): Promise<void>
  stop(): void
}

export interface RealtimeTranscriberOptions {
  onUpdate(text: { finalText: string; interimText: string }): void
  onError?(err: unknown): void
  getSession: () => Promise<RealtimeSessionResponse>
  createSocket?: (url: string) => RealtimeSocket
  createAudioSource?: () => RealtimeAudioSource
}

export interface RealtimeSocket {
  readonly readyState: number
  addEventListener(type: string, listener: (event: Event) => void): void
  send(data: string): void
  close(code?: number, reason?: string): void
}

export interface RealtimeAudioSource {
  start(onSamples: (samples: Float32Array) => void): Promise<void>
  stop(): void
}

export function float32ToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2)
  const view = new DataView(bytes.buffer)
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index] ?? 0))
    const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7fff
    view.setInt16(index * 2, Math.round(pcm), true)
  }
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const WORKLET_SOURCE = `
class RelayPcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const samples = inputs[0] && inputs[0][0]
    if (samples && samples.length) {
      const copy = samples.slice()
      this.port.postMessage(copy.buffer, [copy.buffer])
    }
    return true
  }
}
registerProcessor("relay-pcm-processor", RelayPcmProcessor)
`

export function createBrowserRealtimeAudioSource(): RealtimeAudioSource {
  let stream: MediaStream | null = null
  let context: AudioContext | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let worklet: AudioWorkletNode | null = null
  let silentGain: GainNode | null = null

  const stop = () => {
    worklet?.port.close()
    source?.disconnect()
    worklet?.disconnect()
    silentGain?.disconnect()
    stream?.getTracks().forEach((track) => track.stop())
    if (context && context.state !== "closed") void context.close()
    stream = null
    context = null
    source = null
    worklet = null
    silentGain = null
  }

  return {
    async start(onSamples) {
      if (stream) throw new Error("audio_source_started")
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      try {
        context = new AudioContext({
          latencyHint: "interactive",
          sampleRate: RELAY_SAMPLE_RATE_HZ,
        })
        if (context.sampleRate !== RELAY_SAMPLE_RATE_HZ) {
          throw new Error("unsupported_audio_sample_rate")
        }
        const module = new Blob([WORKLET_SOURCE], {
          type: "text/javascript",
        })
        const moduleUrl = URL.createObjectURL(module)
        try {
          await context.audioWorklet.addModule(moduleUrl)
        } finally {
          URL.revokeObjectURL(moduleUrl)
        }
        source = context.createMediaStreamSource(stream)
        worklet = new AudioWorkletNode(context, "relay-pcm-processor", {
          channelCount: 1,
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        })
        silentGain = context.createGain()
        silentGain.gain.value = 0
        worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
          onSamples(new Float32Array(event.data))
        }
        source.connect(worklet)
        worklet.connect(silentGain)
        silentGain.connect(context.destination)
        await context.resume()
      } catch (error) {
        stop()
        throw error
      }
    },
    stop,
  }
}

function parseRelayEvent(value: unknown): RealtimeEvent | null {
  if (!value || typeof value !== "object") return null
  const event = value as Record<string, unknown>
  if (
    (event.type !== DELTA && event.type !== COMPLETED) ||
    typeof event.itemId !== "string" ||
    typeof event.text !== "string"
  ) {
    return null
  }
  return {
    type: event.type,
    itemId: event.itemId,
    text: event.text,
  }
}

/**
 * Live microphone transcription through the provider-neutral relay. The first
 * application message authorizes the socket before microphone capture starts.
 * `stop()` tears down tracks, worklet resources, and the socket idempotently.
 */
export function createRealtimeTranscriber(
  opts: RealtimeTranscriberOptions,
): RealtimeTranscriber {
  const createSocket =
    opts.createSocket ??
    ((url: string): RealtimeSocket => new WebSocket(url) as RealtimeSocket)
  const createAudioSource =
    opts.createAudioSource ?? createBrowserRealtimeAudioSource
  let socket: RealtimeSocket | null = null
  let audioSource: RealtimeAudioSource | null = null
  let state: TranscriptState = emptyTranscript
  let stopped = false

  const teardown = () => {
    audioSource?.stop()
    audioSource = null
    try {
      socket?.close(1000, "client_closed")
    } catch {
      // The socket may already be closed.
    }
    socket = null
  }

  return {
    async start() {
      stopped = false
      state = emptyTranscript
      const session = await opts.getSession()
      if (
        !session.relayUrl ||
        !session.ticket ||
        session.expiresAt <= Date.now()
      ) {
        throw new Error("invalid_realtime_session")
      }

      const connection = createSocket(session.relayUrl)
      socket = connection
      try {
        await new Promise<void>((resolve, reject) => {
          let settled = false
          connection.addEventListener("open", () => {
            if (settled) return
            settled = true
            resolve()
          })
          connection.addEventListener("error", () => {
            if (settled) return
            settled = true
            reject(new Error("relay_connection_failed"))
          })
          connection.addEventListener("close", () => {
            if (settled) return
            settled = true
            reject(new Error("relay_connection_closed"))
          })
        })
        if (stopped || connection.readyState !== SOCKET_OPEN) {
          throw new Error("relay_connection_cancelled")
        }
        await new Promise<void>((resolve, reject) => {
          let settled = false
          connection.addEventListener("message", (rawEvent) => {
            if (settled) return
            const message = rawEvent as MessageEvent<unknown>
            if (typeof message.data !== "string") return
            try {
              const event = JSON.parse(message.data) as { type?: unknown }
              if (event.type !== "relay.ready") return
              settled = true
              resolve()
            } catch {
              // Ignore malformed relay messages while awaiting readiness.
            }
          })
          connection.addEventListener("error", () => {
            if (settled) return
            settled = true
            reject(new Error("relay_setup_failed"))
          })
          connection.addEventListener("close", () => {
            if (settled) return
            settled = true
            reject(new Error("relay_setup_closed"))
          })
          connection.send(
            JSON.stringify({ type: "relay.start", ticket: session.ticket }),
          )
        })
        if (stopped || connection.readyState !== SOCKET_OPEN) {
          throw new Error("relay_connection_cancelled")
        }
        connection.addEventListener("message", (rawEvent) => {
          const message = rawEvent as MessageEvent<unknown>
          if (typeof message.data !== "string") return
          try {
            const event = parseRelayEvent(JSON.parse(message.data))
            if (!event) return
            state = accumulateTranscript(state, event)
            opts.onUpdate(transcriptText(state))
          } catch {
            // Ignore malformed relay messages.
          }
        })
        connection.addEventListener("close", (rawEvent) => {
          if (stopped) return
          const event = rawEvent as CloseEvent
          teardown()
          opts.onError?.(
            new Error(
              event.code === 1000
                ? "relay_connection_closed"
                : "relay_connection_failed",
            ),
          )
        })

        const capture = createAudioSource()
        audioSource = capture
        await capture.start((samples) => {
          if (stopped || connection.readyState !== SOCKET_OPEN) return
          connection.send(
            JSON.stringify({
              type: "audio.append",
              audio: float32ToPcm16Base64(samples),
            }),
          )
        })
      } catch (error) {
        teardown()
        throw error
      }
    },
    stop() {
      stopped = true
      teardown()
    },
  }
}
