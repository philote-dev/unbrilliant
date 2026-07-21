import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import { createSpeaker, type Speaker } from "../modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveTtsModel,
  resolveTtsVoice,
} from "../modelConfig"
import { resolveVoiceModelRequest } from "../voiceCatalog"

export interface SpeakArgs {
  text: string
  model?: string
}

export interface SpeakResult {
  audio: string | null // base64-encoded audio bytes
  mime: string | null
}

// Poly's spoken lines are short questions/probes; cap input so a malformed or
// hostile request can't run up TTS cost or latency.
const MAX_TEXT = 600

const POLY_INSTRUCTIONS =
  "Speak warmly and encouragingly, like a friendly, upbeat tutor. Keep it natural and kind."

export async function synthesizeSpeech(
  speaker: Speaker,
  model: string,
  voice: string,
  args: SpeakArgs,
): Promise<SpeakResult> {
  const text = (args?.text ?? "").trim().slice(0, MAX_TEXT)
  if (!text) return { audio: null, mime: null }
  const result = await speaker.speak({ text, model, voice, instructions: POLY_INSTRUCTIONS })
  return { audio: result.audio.toString("base64"), mime: result.mime }
}

export const polySpeak = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<SpeakResult> => {
    let provider = "unknown"
    let model = "unknown"
    let voice = "unknown"
    try {
      const settings = resolveProviderSettings(AI_API_KEY.value(), {
        feature: "tts",
        user_id: request.auth?.uid ?? "anonymous",
      })
      provider = settings.provider
      const args = request.data as SpeakArgs
      voice = resolveTtsVoice()
      model = resolveVoiceModelRequest(
        "tts",
        args.model,
        resolveTtsModel(),
      )
      return await synthesizeSpeech(
        createSpeaker(settings),
        model,
        voice,
        args,
      )
    } catch (error) {
      logger.error("polySpeak failed", {
        feature: "tts",
        provider,
        model,
        voice,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { audio: null, mime: null }
    }
  },
)
