import { httpsCallable } from "firebase/functions"

import { functions } from "@/lib/firebase"

export interface HealthResult {
  ok: boolean
  provider: string
  model: string
  reply: string
  uid: string | null
}

export async function polyHealthCheck(): Promise<HealthResult> {
  const callable = httpsCallable<Record<string, never>, HealthResult>(
    functions,
    "polyHealthCheck",
  )
  const res = await callable({})
  return res.data
}

export type ModelPlaygroundFeature = "hint" | "score" | "probe"

export interface ModelPlaygroundRequest {
  feature: ModelPlaygroundFeature
  fixtureId: string
  models: string[]
  input: Record<string, unknown>
}

export interface ModelPlaygroundResult {
  model: {
    id: string
    label: string
    inputUsdPerMillion: number
    outputUsdPerMillion: number
    priceReference: string
  }
  output: string
  passed: boolean
  reasons: string[]
  durationMs: number
  usage: {
    inputTokens: number | null
    outputTokens: number | null
    totalTokens: number | null
  }
  requestCount: number
  estimatedCostUsd: number | null
}

export async function compareModels(
  request: ModelPlaygroundRequest,
): Promise<ModelPlaygroundResult[]> {
  const callable = httpsCallable<ModelPlaygroundRequest, ModelPlaygroundResult[]>(
    functions,
    "polyModelCompare",
  )
  const res = await callable(request)
  return res.data
}

export type PolyWorkbenchRole = "hint" | "score" | "probe"
export type PolyWorkbenchScenarioId = "stacks" | "queues"

export interface PolyWorkbenchModel {
  id: string
  label: string
  inputUsdPerMillion: number
  outputUsdPerMillion: number
  priceReference: string
}

export interface PolyWorkbenchRequest {
  role: PolyWorkbenchRole
  model: string
  scenarioId: PolyWorkbenchScenarioId
  input: Record<string, unknown>
}

export interface PolyWorkbenchTraceAttempt {
  request: {
    system: string
    user: string
    model: string
    temperature?: number
  }
  rawResponse: string
}

export interface PolyWorkbenchDecomposition {
  conceptId: string
  propositions: Array<{
    id: string
    text: string
    verdict: Verdict | null
    probeFocus: string
  }>
  selectedProbeId: string | null
}

export interface PolyWorkbenchDiagnostics {
  attempts: PolyWorkbenchTraceAttempt[]
  decomposition: PolyWorkbenchDecomposition | null
}

export interface PolyWorkbenchResult {
  role: PolyWorkbenchRole
  model: PolyWorkbenchModel
  output: HintResponse | ScoreResponse | ProbeResponse
  durationMs: number
  requestCount: number
  usage: ModelPlaygroundResult["usage"]
  estimatedCostUsd: number | null
  diagnostics: PolyWorkbenchDiagnostics
}

export async function loadPolyWorkbenchCatalog(): Promise<PolyWorkbenchModel[]> {
  const callable = httpsCallable<Record<string, never>, PolyWorkbenchModel[]>(
    functions,
    "polyWorkbenchCatalog",
  )
  const res = await callable({})
  return res.data
}

export async function runPolyWorkbenchRole(
  request: PolyWorkbenchRequest,
): Promise<PolyWorkbenchResult> {
  const callable = httpsCallable<PolyWorkbenchRequest, PolyWorkbenchResult>(
    functions,
    "polyWorkbenchRole",
  )
  const res = await callable(request)
  return res.data
}

export interface HintRequest {
  stageId: string
  skill: string
  discipline: "stack" | "queue" | "array" | "linked-list"
  learnerOrder: string[]
  priorHint?: string
  /** Multi-step beats: the learner's operation trace as readable steps. */
  attempt?: string[]
  /** Structural read from the client diagnose engine (kind + 1-based step). */
  diagnosis?: { kind: string; stepNumber: number }
  /** Edge-case caching + stall nudge + phrasing. */
  boundary?: boolean
  configKey?: string
  mode?: "hint" | "nudge"
  attemptIndex?: number
}

export interface HintResponse {
  hint: string | null
}

export async function requestHint(req: HintRequest): Promise<HintResponse> {
  const callable = httpsCallable<HintRequest, HintResponse>(functions, "polyHint")
  const res = await callable(req)
  return res.data
}

export type Verdict = "covered" | "partial" | "missing"
export interface PropScore {
  id: string
  verdict: Verdict
}
export interface ScoreRequest {
  conceptId: string
  explanation: string
}
export interface ScoreResponse {
  scores: PropScore[]
  weakest: string | null
}
export interface ProbeRequest {
  conceptId: string
  propositionId: string
  explanation: string
}
export interface ProbeResponse {
  question: string | null
}

export async function scoreExplanation(req: ScoreRequest): Promise<ScoreResponse> {
  const callable = httpsCallable<ScoreRequest, ScoreResponse>(functions, "polyScore")
  const res = await callable(req)
  return res.data
}

export async function requestProbe(req: ProbeRequest): Promise<ProbeResponse> {
  const callable = httpsCallable<ProbeRequest, ProbeResponse>(functions, "polyProbe")
  const res = await callable(req)
  return res.data
}

export interface SpeakRequest {
  text: string
  model?: string
}

export interface SpeakResponse {
  audio: string | null
  mime: string | null
}

export async function speak(req: SpeakRequest): Promise<SpeakResponse> {
  const callable = httpsCallable<SpeakRequest, SpeakResponse>(functions, "polySpeak")
  const res = await callable(req)
  return res.data
}

export interface TranscribeRequest {
  audio: string
  mime: string
  model?: string
}

export interface TranscribeResponse {
  text: string | null
}

export async function transcribe(req: TranscribeRequest): Promise<TranscribeResponse> {
  const callable = httpsCallable<TranscribeRequest, TranscribeResponse>(functions, "polyTranscribe")
  const res = await callable(req)
  return res.data
}

export type VoiceCapability = "tts" | "batch_stt" | "realtime"
export type VoiceVerification = "verified" | "pending" | "rejected"

export interface VoiceCapabilityRecord {
  modelId: string
  capability: VoiceCapability
  audio: {
    inputMimeTypes?: string[]
    outputMimeTypes?: string[]
    encoding?: "pcm16"
    sampleRateHz?: number
    voiceControl?: string
    instructions?: boolean
  }
  referencePrice: {
    amountUsd: number | null
    unit: string
  }
  verification: VoiceVerification
  productionDefault?: boolean
}

export interface VoiceCatalogResponse {
  candidates: VoiceCapabilityRecord[]
  productionDefaults: Record<VoiceCapability, string | null>
}

export async function loadVoiceCatalog(): Promise<VoiceCatalogResponse> {
  const callable = httpsCallable<Record<string, never>, VoiceCatalogResponse>(
    functions,
    "polyVoiceCatalog",
  )
  const res = await callable({})
  return res.data
}

export interface RealtimeSessionRequest {
  model?: string
}

export interface RealtimeSessionResponse {
  relayUrl: string
  ticket: string
  expiresAt: number
  model: string
}

export async function realtimeSession(
  request: RealtimeSessionRequest = {},
): Promise<RealtimeSessionResponse> {
  const callable = httpsCallable<
    RealtimeSessionRequest,
    RealtimeSessionResponse
  >(
    functions,
    "polyRealtimeSession",
  )
  const res = await callable(request)
  return res.data
}
