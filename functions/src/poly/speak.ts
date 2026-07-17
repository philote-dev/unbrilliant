import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import { createSpeaker, type Speaker } from "../modelProvider"
import {
  OPENAI_TTS_API_KEY,
  resolveTtsModel,
  resolveTtsVoice,
} from "../modelConfig"

export interface SpeakArgs {
  text: string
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
  const buf = await speaker.speak({ text, model, voice, instructions: POLY_INSTRUCTIONS })
  // mime is coupled to OpenAI's mp3 default response_format for TTS audio.
  return { audio: buf.toString("base64"), mime: "audio/mpeg" }
}

export const polySpeak = onCall(
  { secrets: [OPENAI_TTS_API_KEY] },
  async (request): Promise<SpeakResult> => {
    let model = "unknown"
    let voice = "unknown"
    try {
      // Keep this direct path until the TTS compatibility task provides removal
      // evidence. Text gateway success alone is not sufficient.
      const settings = {
        provider: "openai" as const,
        apiKey: OPENAI_TTS_API_KEY.value(),
        baseURL: undefined,
        metadata: {
          feature: "tts",
          user_id: request.auth?.uid ?? "anonymous",
        },
      }
      model = resolveTtsModel()
      voice = resolveTtsVoice()
      return await synthesizeSpeech(
        createSpeaker(settings),
        model,
        voice,
        request.data as SpeakArgs,
      )
    } catch (error) {
      logger.error("polySpeak failed", {
        feature: "tts",
        provider: "openai",
        model,
        voice,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { audio: null, mime: null }
    }
  },
)
