import OpenAI, { toFile } from "openai"
import type { ProviderSettings } from "./modelConfig"

export interface CompletionRequest {
  system: string
  user: string
  model: string
  temperature?: number
}

export interface Completer {
  complete(req: CompletionRequest): Promise<string>
}

export interface CompletionUsage {
  inputTokens: number | null
  outputTokens: number | null
  totalTokens: number | null
}

export interface MeasuredCompletion {
  content: string
  usage: CompletionUsage
}

export interface MeasuredCompleter {
  complete(req: CompletionRequest): Promise<MeasuredCompletion>
}

export interface SpeechRequest {
  text: string
  model: string
  voice: string
  instructions?: string
}

export interface SpeechResult {
  audio: Buffer
  mime: string | null
}

export interface Speaker {
  speak(req: SpeechRequest): Promise<SpeechResult>
}

export interface TranscriptionRequest {
  audio: Buffer
  filename: string
  model: string
}

export interface Transcriber {
  transcribe(req: TranscriptionRequest): Promise<string>
}

type ClientOptions = ConstructorParameters<typeof OpenAI>[0]

export function buildClientOptions(settings: ProviderSettings): ClientOptions {
  const common = {
    apiKey: settings.apiKey,
    baseURL: settings.baseURL,
    maxRetries: 0,
    timeout: 15_000,
  }
  if (settings.provider !== "truefoundry") return common
  return {
    ...common,
    defaultHeaders: {
      "x-tfy-metadata": JSON.stringify(settings.metadata),
      "x-tfy-strict-openai": "true",
    },
  }
}

function createSdkClient(settings: ProviderSettings): OpenAI {
  return new OpenAI(buildClientOptions(settings))
}

export function modelCompleter(client: OpenAI): Completer {
  return {
    async complete({ system, user, model, temperature }) {
      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        ...(temperature === undefined ? {} : { temperature }),
      })
      return response.choices[0]?.message?.content ?? ""
    },
  }
}

export function modelMeasuredCompleter(client: OpenAI): MeasuredCompleter {
  return {
    async complete({ system, user, model, temperature }) {
      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        ...(temperature === undefined ? {} : { temperature }),
      })
      return {
        content: response.choices[0]?.message?.content ?? "",
        usage: {
          inputTokens: response.usage?.prompt_tokens ?? null,
          outputTokens: response.usage?.completion_tokens ?? null,
          totalTokens: response.usage?.total_tokens ?? null,
        },
      }
    },
  }
}

export function createCompleter(settings: ProviderSettings): Completer {
  return modelCompleter(createSdkClient(settings))
}

export function createMeasuredCompleter(settings: ProviderSettings): MeasuredCompleter {
  return modelMeasuredCompleter(createSdkClient(settings))
}

export function modelSpeaker(client: OpenAI): Speaker {
  return {
    async speak({ text, model, voice, instructions }) {
      const response = await client.audio.speech.create({
        model,
        voice,
        input: text,
        response_format: "mp3",
        ...(instructions ? { instructions } : {}),
      })
      return {
        audio: Buffer.from(await response.arrayBuffer()),
        mime: response.headers.get("content-type"),
      }
    },
  }
}

export function createSpeaker(settings: ProviderSettings): Speaker {
  return modelSpeaker(createSdkClient(settings))
}

export function modelTranscriber(client: OpenAI): Transcriber {
  return {
    async transcribe({ audio, filename, model }) {
      const file = await toFile(audio, filename)
      const response = await client.audio.transcriptions.create({ file, model })
      return response.text ?? ""
    },
  }
}

export function createTranscriber(settings: ProviderSettings): Transcriber {
  return modelTranscriber(createSdkClient(settings))
}
