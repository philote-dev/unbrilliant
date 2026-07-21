import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveRealtimeModel,
  resolveSttModel,
  resolveTtsModel,
  type ProviderSettings,
} from "./modelConfig"

export type VoiceCapability = "tts" | "batch_stt" | "realtime"
export type VoiceVerification = "verified" | "pending" | "rejected"

export interface VoiceAudioRequirements {
  inputMimeTypes?: string[]
  outputMimeTypes?: string[]
  encoding?: "pcm16"
  sampleRateHz?: number
  voiceControl?: string
  instructions?: boolean
}

export interface VoiceReferencePrice {
  amountUsd: number | null
  unit: string
}

export interface VoiceCapabilityRecord {
  modelId: string
  capability: VoiceCapability
  audio: VoiceAudioRequirements
  referencePrice: VoiceReferencePrice
  verification: VoiceVerification
}

export interface VoiceCatalogRecord extends VoiceCapabilityRecord {
  productionDefault: boolean
}

export interface VoiceCatalogResponse {
  candidates: VoiceCatalogRecord[]
  productionDefaults: Record<VoiceCapability, string | null>
}

export const VOICE_CAPABILITY_REGISTRY: readonly VoiceCapabilityRecord[] = [
  {
    modelId: "whisper-1",
    capability: "batch_stt",
    audio: {
      inputMimeTypes: [
        "audio/webm",
        "audio/ogg",
        "audio/wav",
        "audio/mp4",
        "audio/mpeg",
      ],
    },
    referencePrice: { amountUsd: null, unit: "audio minute" },
    verification: "verified",
  },
  {
    modelId: "openai-group/whisper-1",
    capability: "batch_stt",
    audio: {
      inputMimeTypes: [
        "audio/webm",
        "audio/ogg",
        "audio/wav",
        "audio/mp4",
        "audio/mpeg",
      ],
    },
    referencePrice: { amountUsd: null, unit: "audio minute" },
    verification: "verified",
  },
  {
    modelId: "gemini-2.5-flash-preview-tts",
    capability: "tts",
    audio: {
      outputMimeTypes: ["audio/mpeg"],
      voiceControl: "provider-specific",
      instructions: true,
    },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "rejected",
  },
  {
    modelId: "gemini-2.5-pro-preview-tts",
    capability: "tts",
    audio: {
      outputMimeTypes: ["audio/mpeg"],
      voiceControl: "provider-specific",
      instructions: true,
    },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "rejected",
  },
  {
    modelId: "gemini-group/gemini-2.5-flash-preview-tts",
    capability: "tts",
    audio: {
      outputMimeTypes: ["audio/mpeg"],
      voiceControl: "provider-specific",
      instructions: true,
    },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "rejected",
  },
  {
    modelId: "gemini-group/gemini-2.5-pro-preview-tts",
    capability: "tts",
    audio: {
      outputMimeTypes: ["audio/mpeg"],
      voiceControl: "provider-specific",
      instructions: true,
    },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "rejected",
  },
]

export function validateVoiceCapabilityRegistry(
  records: readonly VoiceCapabilityRecord[],
): void {
  const keys = new Set<string>()
  for (const record of records) {
    if (!record.modelId.trim()) throw new Error("Voice capability model ID is required")
    const key = `${record.modelId}:${record.capability}`
    if (keys.has(key)) throw new Error(`Duplicate voice capability record: ${key}`)
    keys.add(key)
    if (Object.keys(record.audio).length === 0) {
      throw new Error(`${key} must declare required audio settings`)
    }
    if (!record.referencePrice.unit.trim()) {
      throw new Error(`${key} must declare a reference price unit`)
    }
    if (
      record.referencePrice.amountUsd !== null &&
      (!Number.isFinite(record.referencePrice.amountUsd) ||
        record.referencePrice.amountUsd < 0)
    ) {
      throw new Error(`${key} has an invalid reference price`)
    }
  }
}

export function parseGatewayModelIds(payload: unknown): Set<string> {
  if (!payload || typeof payload !== "object" || !("data" in payload)) return new Set()
  const data = (payload as { data?: unknown }).data
  if (!Array.isArray(data)) return new Set()
  return new Set(
    data.flatMap((entry) =>
      entry &&
      typeof entry === "object" &&
      "id" in entry &&
      typeof (entry as { id?: unknown }).id === "string" &&
      (entry as { id: string }).id.trim()
        ? [(entry as { id: string }).id.trim()]
        : [],
    ),
  )
}

export function filterAuthorizedVoiceCapabilities(
  records: readonly VoiceCapabilityRecord[],
  authorizedModelIds: ReadonlySet<string>,
): VoiceCapabilityRecord[] {
  validateVoiceCapabilityRegistry(records)
  return records.filter(
    (record) =>
      record.verification === "verified" && authorizedModelIds.has(record.modelId),
  )
}

export function formatReferencePrice(price: VoiceReferencePrice): string {
  if (price.amountUsd === null) return "Unavailable"
  return `$${price.amountUsd.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")} / ${price.unit}`
}

export function resolveVoiceModelRequest(
  capability: VoiceCapability,
  requestedModel: string | undefined,
  configuredModel: string | null,
): string {
  const requested = requestedModel?.trim()
  if (!requested) {
    if (!configuredModel) throw new Error(`No verified ${capability} model is configured`)
    return configuredModel
  }
  if (process.env.FUNCTIONS_EMULATOR !== "true") {
    throw new Error(
      "Voice candidate overrides are available only in the local emulator",
    )
  }
  const candidate = VOICE_CAPABILITY_REGISTRY.find(
    (record) =>
      record.modelId === requested &&
      record.capability === capability &&
      record.verification === "verified",
  )
  if (!candidate) {
    throw new Error(`${requested} is not a verified ${capability} candidate`)
  }
  return candidate.modelId
}

function configuredVoiceModel(capability: VoiceCapability): string | null {
  if (capability === "tts") return resolveTtsModel()
  if (capability === "batch_stt") return resolveSttModel()
  return resolveRealtimeModel()
}

function configuredVoiceModels(): Record<VoiceCapability, string | null> {
  return {
    tts: configuredVoiceModel("tts"),
    batch_stt: configuredVoiceModel("batch_stt"),
    realtime: configuredVoiceModel("realtime"),
  }
}

export function markProductionDefaults(
  records: readonly VoiceCapabilityRecord[],
): VoiceCatalogRecord[] {
  return records.map((record) => ({
    ...record,
    productionDefault:
      configuredVoiceModel(record.capability) === record.modelId,
  }))
}

function modelsUrl(baseURL: string): string {
  return `${baseURL.replace(/\/+$/, "")}/models`
}

export async function fetchGatewayModelIds(
  settings: ProviderSettings,
  fetchImpl: typeof fetch = fetch,
): Promise<Set<string>> {
  if (settings.provider !== "truefoundry" || !settings.baseURL) {
    throw new Error("Voice catalog requires the TrueFoundry gateway")
  }
  const response = await fetchImpl(modelsUrl(settings.baseURL), {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${settings.apiKey}`,
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`Gateway model catalog failed: ${response.status}`)
  return parseGatewayModelIds(await response.json())
}

function requireEmulator(): void {
  if (process.env.FUNCTIONS_EMULATOR !== "true") {
    throw new HttpsError(
      "failed-precondition",
      "Voice catalog is available only in the local emulator",
    )
  }
}

export const polyVoiceCatalog = onCall(
  { secrets: [AI_API_KEY] },
  async (): Promise<VoiceCatalogResponse> => {
    requireEmulator()
    try {
      const settings = resolveProviderSettings(AI_API_KEY.value(), {
        feature: "voice_catalog",
      })
      const modelIds = await fetchGatewayModelIds(settings)
      return {
        candidates: markProductionDefaults(
          filterAuthorizedVoiceCapabilities(
            VOICE_CAPABILITY_REGISTRY,
            modelIds,
          ),
        ),
        productionDefaults: configuredVoiceModels(),
      }
    } catch (error) {
      logger.error("polyVoiceCatalog failed", {
        feature: "voice_catalog",
        error: error instanceof Error ? error.name : "unknown",
      })
      throw new HttpsError("unavailable", "Voice catalog is unavailable")
    }
  },
)
