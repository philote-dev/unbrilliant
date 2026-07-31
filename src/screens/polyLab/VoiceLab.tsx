import { useEffect, useRef, useState } from "react"
import { AudioLines, Mic, Radio, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  loadVoiceCatalog,
  realtimeSession,
  speak,
  transcribe,
  type SpeakRequest,
  type SpeakResponse,
  type VoiceCapability,
  type VoiceCapabilityRecord,
  type VoiceCatalogResponse,
} from "@/lib/ai/polyClient"
import {
  createRealtimeTranscriber,
  type RealtimeTranscriber,
} from "@/lib/ai/realtimeTranscriber"
import {
  base64ToBlob,
  createRecorder,
  playAudioBlob,
  type VoiceRecorder,
} from "@/lib/ai/voice"

type TranscriptUpdate = { finalText: string; interimText: string }
type VoiceSelections = Record<VoiceCapability, string>
type ReceiptStatus = "Success" | "Failure"

interface VoiceReceipt {
  id: number
  capability: VoiceCapability
  model: string
  latencyMs: number
  status: ReceiptStatus
  result: string
  failureReason: string | null
}

export interface VoiceLabProps {
  loadCatalog?: () => Promise<VoiceCatalogResponse>
  speak?: (request: SpeakRequest) => Promise<SpeakResponse>
  play?: (blob: Blob) => Promise<void>
  createBatchRecorder?: (model: string) => VoiceRecorder
  createLiveTranscriber?: (
    model: string,
    callbacks: {
      onUpdate: (update: TranscriptUpdate) => void
      onError: (error: unknown) => void
    },
  ) => RealtimeTranscriber
  now?: () => number
}

const CAPABILITIES: readonly VoiceCapability[] = [
  "tts",
  "batch_stt",
  "realtime",
]

const CAPABILITY_LABELS: Record<VoiceCapability, string> = {
  tts: "TTS",
  batch_stt: "Batch STT",
  realtime: "Realtime",
}

function safeFailureReason(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Microphone permission denied."
  }
  return "Voice request failed."
}

function defaultBatchRecorder(model: string): VoiceRecorder {
  return createRecorder((request) => transcribe({ ...request, model }))
}

function defaultLiveTranscriber(
  model: string,
  callbacks: {
    onUpdate: (update: TranscriptUpdate) => void
    onError: (error: unknown) => void
  },
): RealtimeTranscriber {
  return createRealtimeTranscriber({
    ...callbacks,
    getSession: () => realtimeSession({ model }),
  })
}

function CapabilitySelect({
  capability,
  catalog,
  productionDefault,
  pending,
  value,
  disabled,
  onChange,
}: {
  capability: VoiceCapability
  catalog: VoiceCapabilityRecord[]
  productionDefault: string | null
  pending: boolean
  value: string
  disabled: boolean
  onChange: (model: string) => void
}) {
  return (
    <div className="rounded-2xl border border-border bg-background/55 p-4">
      <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">
        {CAPABILITY_LABELS[capability]} voice model
        <select
          aria-label={`${CAPABILITY_LABELS[capability]} voice model`}
          value={value}
          disabled={disabled || catalog.length === 0}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 rounded-xl border border-input bg-card px-3 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/70 disabled:opacity-50"
        >
          {catalog.length === 0 ? (
            <option value="">Unavailable</option>
          ) : (
            catalog.map((candidate) => (
              <option key={candidate.modelId} value={candidate.modelId}>
                {candidate.modelId}
              </option>
            ))
          )}
        </select>
      </label>
      <p className="mt-2 text-xs text-muted-foreground">
        {productionDefault
          ? `Production default: ${productionDefault}`
          : "Production default: Not configured"}
      </p>
      {catalog.length === 0 && pending && (
        <p className="mt-1 text-xs text-muted-foreground">
          Pending gateway verification.
        </p>
      )}
    </div>
  )
}

export function VoiceLab({
  loadCatalog = loadVoiceCatalog,
  speak: synthesize = speak,
  play = (blob) => playAudioBlob(blob),
  createBatchRecorder = defaultBatchRecorder,
  createLiveTranscriber = defaultLiveTranscriber,
  now = Date.now,
}: VoiceLabProps) {
  const [catalog, setCatalog] = useState<VoiceCapabilityRecord[]>([])
  const [productionDefaults, setProductionDefaults] = useState<
    Record<VoiceCapability, string | null>
  >({
    tts: null,
    batch_stt: null,
    realtime: null,
  })
  const [selections, setSelections] = useState<VoiceSelections>({
    tts: "",
    batch_stt: "",
    realtime: "",
  })
  const [loading, setLoading] = useState(true)
  const [setupError, setSetupError] = useState(false)
  const [ttsText, setTtsText] = useState(
    "Stacks put the newest item within reach first.",
  )
  const [ttsRunning, setTtsRunning] = useState(false)
  const [batchRecorder, setBatchRecorder] = useState<VoiceRecorder | null>(null)
  const [liveTranscriber, setLiveTranscriber] =
    useState<RealtimeTranscriber | null>(null)
  const [liveText, setLiveText] = useState("")
  const [receipts, setReceipts] = useState<VoiceReceipt[]>([])
  const [promoted, setPromoted] = useState<string | null>(null)
  const receiptId = useRef(0)
  const batchStartedAt = useRef(0)
  const liveStartedAt = useRef(0)
  const liveTextRef = useRef("")
  const batchRecorderRef = useRef<VoiceRecorder | null>(null)
  const liveTranscriberRef = useRef<RealtimeTranscriber | null>(null)

  const candidates = (capability: VoiceCapability) =>
    catalog.filter(
      (candidate) =>
        candidate.capability === capability &&
        candidate.verification === "verified",
    )

  const hasPendingCandidate = (capability: VoiceCapability) =>
    catalog.some(
      (candidate) =>
        candidate.capability === capability &&
        candidate.verification === "pending",
    )

  const addReceipt = (
    receipt: Omit<VoiceReceipt, "id" | "latencyMs"> & {
      startedAt: number
    },
  ) => {
    const { startedAt, ...details } = receipt
    const next: VoiceReceipt = {
      id: (receiptId.current += 1),
      latencyMs: Math.max(0, Math.round(now() - startedAt)),
      ...details,
    }
    setReceipts((current) => [next, ...current])
  }

  useEffect(() => {
    let current = true
    void loadCatalog()
      .then((response) => {
        if (!current) return
        const verified = response.candidates.filter(
          (record) => record.verification === "verified",
        )
        setCatalog(response.candidates)
        setProductionDefaults(response.productionDefaults)
        setSelections({
          tts:
            verified.find((record) => record.capability === "tts")?.modelId ??
            "",
          batch_stt:
            verified.find((record) => record.capability === "batch_stt")
              ?.modelId ?? "",
          realtime:
            verified.find((record) => record.capability === "realtime")
              ?.modelId ?? "",
        })
      })
      .catch(() => {
        if (current) setSetupError(true)
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
      batchRecorderRef.current?.cancel()
      liveTranscriberRef.current?.stop()
    }
  }, [loadCatalog])

  const runTts = async () => {
    const model = selections.tts
    if (!model || !ttsText.trim() || ttsRunning) return
    const startedAt = now()
    setTtsRunning(true)
    try {
      const result = await synthesize({ text: ttsText.trim(), model })
      if (!result.audio || !result.mime) throw new Error("empty_audio")
      await play(base64ToBlob(result.audio, result.mime))
      addReceipt({
        capability: "tts",
        model,
        startedAt,
        status: "Success",
        result: `Playable audio · ${result.mime}`,
        failureReason: null,
      })
    } catch (error) {
      addReceipt({
        capability: "tts",
        model,
        startedAt,
        status: "Failure",
        result: "No playable audio",
        failureReason: safeFailureReason(error),
      })
    } finally {
      setTtsRunning(false)
    }
  }

  const toggleBatch = async () => {
    const model = selections.batch_stt
    if (!model) return
    if (!batchRecorder) {
      const startedAt = now()
      const recorder = createBatchRecorder(model)
      try {
        await recorder.start()
        batchStartedAt.current = startedAt
        batchRecorderRef.current = recorder
        setBatchRecorder(recorder)
      } catch (error) {
        recorder.cancel()
        addReceipt({
          capability: "batch_stt",
          model,
          startedAt,
          status: "Failure",
          result: "No transcript",
          failureReason: safeFailureReason(error),
        })
      }
      return
    }

    batchRecorderRef.current = null
    setBatchRecorder(null)
    const text = (await batchRecorder.stop()).trim()
    addReceipt({
      capability: "batch_stt",
      model,
      startedAt: batchStartedAt.current,
      status: text ? "Success" : "Failure",
      result: text || "No transcript",
      failureReason: text ? null : "Voice request failed.",
    })
  }

  const toggleRealtime = async () => {
    const model = selections.realtime
    if (!model) return
    if (liveTranscriber) {
      liveTranscriber.stop()
      liveTranscriberRef.current = null
      setLiveTranscriber(null)
      const transcript = liveTextRef.current.trim()
      addReceipt({
        capability: "realtime",
        model,
        startedAt: liveStartedAt.current,
        status: transcript ? "Success" : "Failure",
        result: transcript || "No transcript",
        failureReason: transcript ? null : "Voice request failed.",
      })
      return
    }

    const startedAt = now()
    setLiveText("")
    liveTextRef.current = ""
    const transcriber = createLiveTranscriber(model, {
      onUpdate: ({ finalText, interimText }) => {
        const next = [finalText, interimText].filter(Boolean).join(" ").trim()
        liveTextRef.current = next
        setLiveText(next)
      },
      onError: (error) => {
        if (liveTranscriberRef.current !== transcriber) return
        liveTranscriberRef.current = null
        setLiveTranscriber(null)
        addReceipt({
          capability: "realtime",
          model,
          startedAt,
          status: "Failure",
          result: "No transcript",
          failureReason: safeFailureReason(error),
        })
      },
    })
    try {
      await transcriber.start()
      liveStartedAt.current = startedAt
      liveTranscriberRef.current = transcriber
      setLiveTranscriber(transcriber)
    } catch (error) {
      transcriber.stop()
      addReceipt({
        capability: "realtime",
        model,
        startedAt,
        status: "Failure",
        result: "No transcript",
        failureReason: safeFailureReason(error),
      })
    }
  }

  const busy = ttsRunning || Boolean(batchRecorder) || Boolean(liveTranscriber)

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lilac-soft text-lilac-strong">
          <AudioLines className="size-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Voice Lab</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            Exercise each verified voice boundary independently. Experimental
            choices stay separate from configured production defaults.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        {CAPABILITIES.map((capability) => (
          <CapabilitySelect
            key={capability}
            capability={capability}
            catalog={candidates(capability)}
            productionDefault={productionDefaults[capability]}
            pending={hasPendingCandidate(capability)}
            value={selections[capability]}
            disabled={loading || busy}
            onChange={(model) =>
              setSelections((current) => ({
                ...current,
                [capability]: model,
              }))
            }
          />
        ))}
      </div>

      {setupError && (
        <p
          role="status"
          className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-foreground"
        >
          Voice catalog unavailable.
        </p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2">
            <Volume2 className="size-4 text-lilac-strong" />
            <h3 className="font-semibold text-foreground">Synthesis</h3>
          </div>
          <textarea
            aria-label="TTS sample text"
            value={ttsText}
            maxLength={600}
            onChange={(event) => setTtsText(event.target.value)}
            className="mt-3 min-h-24 w-full rounded-xl border border-input bg-background p-3 text-sm text-foreground"
          />
          <Button
            className="mt-3 w-full"
            disabled={!selections.tts || !ttsText.trim() || ttsRunning}
            onClick={() => void runTts()}
          >
            {ttsRunning ? "Playing..." : "Play TTS sample"}
          </Button>
        </div>

        <div className="rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2">
            <Mic className="size-4 text-lilac-strong" />
            <h3 className="font-semibold text-foreground">Batch transcript</h3>
          </div>
          <p className="mt-3 min-h-24 text-sm leading-relaxed text-muted-foreground">
            Record a short browser clip, then send the completed file through
            the batch speech boundary.
          </p>
          <Button
            className="mt-3 w-full"
            disabled={!selections.batch_stt || ttsRunning || Boolean(liveTranscriber)}
            onClick={() => void toggleBatch()}
          >
            {batchRecorder
              ? "Finish batch recording"
              : "Start batch recording"}
          </Button>
        </div>

        <div className="rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2">
            <Radio className="size-4 text-lilac-strong" />
            <h3 className="font-semibold text-foreground">Live transcript</h3>
          </div>
          <p
            aria-live="polite"
            className="mt-3 min-h-24 rounded-xl bg-muted/45 p-3 text-sm text-foreground"
          >
            {liveText ||
              (selections.realtime
                ? "No live transcript yet."
                : "No verified Realtime candidate.")}
          </p>
          <Button
            className="mt-3 w-full"
            disabled={!selections.realtime || ttsRunning || Boolean(batchRecorder)}
            onClick={() => void toggleRealtime()}
          >
            {!selections.realtime
              ? "Realtime unavailable"
              : liveTranscriber
                ? "Stop Realtime"
                : "Start Realtime"}
          </Button>
        </div>
      </div>

      {promoted && (
        <p className="mt-4 rounded-xl border border-lilac-strong/30 bg-lilac-soft/45 px-3 py-2 text-sm text-foreground">
          Preferred in this lab: {promoted}
        </p>
      )}

      <div className="mt-5">
        <h3 className="text-sm font-semibold text-foreground">Voice receipts</h3>
        <ol className="mt-3 max-h-80 space-y-3 overflow-y-auto pr-1">
          {receipts.length === 0 ? (
            <li className="rounded-xl border border-dashed border-border p-4 text-sm text-faint">
              Run a voice check to add a receipt.
            </li>
          ) : (
            receipts.map((receipt) => (
              <li
                key={receipt.id}
                className="rounded-xl border border-border bg-background/55 p-4"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wide text-foreground">
                    {CAPABILITY_LABELS[receipt.capability]}
                  </span>
                  <span>{receipt.model}</span>
                  <span>{receipt.latencyMs} ms</span>
                  <span>{receipt.status}</span>
                </div>
                <p className="mt-2 text-sm text-foreground">{receipt.result}</p>
                {receipt.failureReason && (
                  <p className="mt-1 text-xs text-danger-foreground">
                    {receipt.failureReason}
                  </p>
                )}
                {receipt.status === "Success" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2"
                    aria-label={`Promote ${receipt.model}`}
                    onClick={() => setPromoted(receipt.model)}
                  >
                    Promote candidate
                  </Button>
                )}
              </li>
            ))
          )}
        </ol>
      </div>
    </section>
  )
}
