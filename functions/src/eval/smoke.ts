import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import {
  createCompleter,
  createSpeaker,
  createTranscriber,
  type Completer,
  type Speaker,
  type Transcriber,
} from "../modelProvider"
import {
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_TTS_VOICE,
  type ProviderSettings,
} from "../modelConfig"

export type SmokeResult =
  | {
      ok: true
      durationMs: number
      bytes?: number
      textLength?: number
      audioBytes?: number
    }
  | {
      ok: false
      durationMs: number
      reason: string
    }

export async function runTextSmoke(
  completer: Completer,
  model: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const text = await completer.complete({
    system: "Reply with exactly: pong",
    user: "ping",
    model,
  })
  return text.trim()
    ? {
        ok: true,
        durationMs: performance.now() - started,
        bytes: Buffer.byteLength(text),
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty response",
      }
}

export async function runSttSmoke(
  transcriber: Transcriber,
  model: string,
  audio: Buffer,
  filename: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const text = await transcriber.transcribe({ audio, filename, model })
  return text.trim()
    ? {
        ok: true,
        durationMs: performance.now() - started,
        textLength: text.trim().length,
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty transcript",
      }
}

export async function runTtsSmoke(
  speaker: Speaker,
  model: string,
  voice: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const audio = await speaker.speak({
    text: "Poly is ready to help.",
    model,
    voice,
    instructions: "Speak warmly and clearly.",
  })
  return audio.byteLength > 0
    ? {
        ok: true,
        durationMs: performance.now() - started,
        audioBytes: audio.byteLength,
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty audio",
      }
}

type Capability = "text" | "stt" | "tts"

export interface SmokeCliDependencies {
  env: NodeJS.ProcessEnv
  readAudio(path: string): Promise<Buffer>
  createCompleter(settings: ProviderSettings): Completer
  createTranscriber(settings: ProviderSettings): Transcriber
  createSpeaker(settings: ProviderSettings): Speaker
  createRunId(): string
  writeOutput(line: string): void
}

class UsageError extends Error {}
class ConfigurationError extends Error {}
class SmokeCheckError extends Error {}

function isCapability(value: string | undefined): value is Capability {
  return value === "text" || value === "stt" || value === "tts"
}

function durationSince(started: number): number {
  return Math.max(0, Math.round((performance.now() - started) * 100) / 100)
}

function redactedErrorClass(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError"
  const name = error.constructor.name
  return /^[A-Za-z][A-Za-z0-9]*$/.test(name) ? name : "Error"
}

function writeFailure(
  deps: SmokeCliDependencies,
  model: string,
  durationMs: number,
  error: unknown,
): 1 {
  deps.writeOutput(JSON.stringify({
    status: "failed",
    model,
    durationMs,
    error: redactedErrorClass(error),
  }))
  return 1
}

function writeSuccess(
  deps: SmokeCliDependencies,
  model: string,
  result: Extract<SmokeResult, { ok: true }>,
): 0 {
  deps.writeOutput(JSON.stringify({
    status: "ok",
    model,
    durationMs: result.durationMs,
    ...(result.bytes === undefined ? {} : { bytes: result.bytes }),
    ...(result.textLength === undefined ? {} : { textLength: result.textLength }),
    ...(result.audioBytes === undefined ? {} : { audioBytes: result.audioBytes }),
  }))
  return 0
}

export async function runSmokeCli(
  args: string[],
  deps: SmokeCliDependencies,
): Promise<0 | 1> {
  const started = performance.now()
  const capabilityArg = args[0]
  const model = (args[1] ?? "").trim()

  if (!isCapability(capabilityArg)) {
    return writeFailure(deps, model, durationSince(started), new UsageError())
  }
  const capability = capabilityArg
  const expectedArgs = capability === "stt" ? 3 : 2
  if (!model || args.length !== expectedArgs) {
    return writeFailure(deps, model, durationSince(started), new UsageError())
  }

  const apiKey = deps.env.AI_API_KEY?.trim()
  if (!apiKey) {
    return writeFailure(
      deps,
      model,
      durationSince(started),
      new ConfigurationError(),
    )
  }

  const settings: ProviderSettings = {
    provider: "truefoundry",
    apiKey,
    baseURL: deps.env.AI_BASE_URL?.trim() || DEFAULT_GATEWAY_BASE_URL,
    metadata: {
      feature: "smoke",
      capability,
      run_id: deps.createRunId(),
    },
  }

  try {
    let result: SmokeResult
    if (capability === "text") {
      result = await runTextSmoke(deps.createCompleter(settings), model)
    } else if (capability === "stt") {
      const audioPath = args[2]
      if (!audioPath) {
        return writeFailure(deps, model, durationSince(started), new UsageError())
      }
      const audio = await deps.readAudio(audioPath)
      result = await runSttSmoke(
        deps.createTranscriber(settings),
        model,
        audio,
        basename(audioPath),
      )
    } else {
      const voice = deps.env.AI_TTS_VOICE?.trim() || DEFAULT_TTS_VOICE
      result = await runTtsSmoke(deps.createSpeaker(settings), model, voice)
    }

    return result.ok
      ? writeSuccess(deps, model, result)
      : writeFailure(deps, model, result.durationMs, new SmokeCheckError())
  } catch (error) {
    return writeFailure(deps, model, durationSince(started), error)
  }
}

const defaultDependencies: SmokeCliDependencies = {
  env: process.env,
  readAudio: readFile,
  createCompleter,
  createTranscriber,
  createSpeaker,
  createRunId: randomUUID,
  writeOutput: (line) => process.stdout.write(`${line}\n`),
}

export async function main(): Promise<void> {
  process.exitCode = await runSmokeCli(
    process.argv.slice(2),
    defaultDependencies,
  )
}

if (require.main === module) {
  void main()
}
