import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import { createTranscriber, type Transcriber } from "../modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveSttModel,
} from "../modelConfig"
import { resolveVoiceModelRequest } from "../voiceCatalog"

export interface TranscribeArgs {
  audio: string // base64-encoded audio bytes
  mime: string
  model?: string
}

export interface TranscribeResult {
  text: string | null
}

// A self-explanation is short; cap decoded audio so a bad request can't push a
// huge file to the STT model.
const MAX_BYTES = 8 * 1024 * 1024

function extFromMime(mime: string): string {
  const m = (mime ?? "").toLowerCase()
  if (m.includes("webm")) return "webm"
  if (m.includes("ogg")) return "ogg"
  if (m.includes("wav")) return "wav"
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "mp4"
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3"
  return "webm"
}

export async function transcribeAudio(
  transcriber: Transcriber,
  model: string,
  args: TranscribeArgs,
): Promise<TranscribeResult> {
  if (!args?.audio) return { text: null }
  const buf = Buffer.from(args.audio, "base64")
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return { text: null }
  const filename = `speech.${extFromMime(args.mime)}`
  const text = await transcriber.transcribe({ audio: buf, filename, model })
  return { text: text.trim() || null }
}

export const polyTranscribe = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<TranscribeResult> => {
    let provider = "unknown"
    let model = "unknown"
    try {
      const settings = resolveProviderSettings(AI_API_KEY.value(), {
        feature: "batch_stt",
        user_id: request.auth?.uid ?? "anonymous",
      })
      provider = settings.provider
      const args = request.data as TranscribeArgs
      model = resolveVoiceModelRequest(
        "batch_stt",
        args.model,
        resolveSttModel(),
      )
      return await transcribeAudio(
        createTranscriber(settings),
        model,
        args,
      )
    } catch (error) {
      logger.error("polyTranscribe failed", {
        feature: "batch_stt",
        provider,
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { text: null }
    }
  },
)
