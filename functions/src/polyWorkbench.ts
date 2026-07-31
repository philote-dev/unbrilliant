import { randomUUID } from "node:crypto"
import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import { AI_API_KEY, resolveProviderSettings } from "./modelConfig"
import {
  createMeasuredCompleter,
  type CompletionUsage,
  type Completer,
  type MeasuredCompleter,
} from "./modelProvider"
import { estimateCostUsd, PLAYGROUND_MODELS, type PlaygroundModel } from "./modelPlayground"
import { generateHint, type HintArgs, type HintResult } from "./poly/hint"
import { probeQuestion, type ProbeArgs, type ProbeResult } from "./poly/probe"
import { rubricFor } from "./poly/rubrics"
import { scoreExplanationDiagnostic, type ScoreArgs, type ScoreResult } from "./poly/score"

export type PolyWorkbenchRole = "hint" | "score" | "probe"
export type PolyWorkbenchScenarioId = "stacks" | "queues"

export interface PolyWorkbenchRequest {
  role: PolyWorkbenchRole
  model: string
  scenarioId: PolyWorkbenchScenarioId
  input: Record<string, unknown>
}

export interface WorkbenchTraceAttempt {
  request: {
    system: string
    user: string
    model: string
    temperature?: number
  }
  rawResponse: string
}

export interface WorkbenchDecomposition {
  conceptId: string
  propositions: Array<{
    id: string
    text: string
    verdict: "covered" | "partial" | "missing" | null
    probeFocus: string
  }>
  selectedProbeId: string | null
}

export interface WorkbenchDiagnostics {
  attempts: WorkbenchTraceAttempt[]
  decomposition: WorkbenchDecomposition | null
}

export interface PolyWorkbenchResult {
  role: PolyWorkbenchRole
  model: PlaygroundModel
  output: HintResult | ScoreResult | ProbeResult
  durationMs: number
  requestCount: number
  usage: CompletionUsage
  estimatedCostUsd: number | null
  diagnostics: WorkbenchDiagnostics
}

export interface PolyWorkbenchDependencies {
  nowMs(): number
  createCompleter(model: string): MeasuredCompleter
}

const SCENARIOS: Record<PolyWorkbenchScenarioId, { hint: HintArgs; conceptId: string }> = {
  stacks: {
    hint: {
      stageId: "stacks-and-queues",
      skill: "stackConstruct",
      discipline: "stack",
      learnerOrder: ["A", "B", "C"],
    },
    conceptId: "stacks",
  },
  queues: {
    hint: {
      stageId: "stacks-and-queues",
      skill: "queueConstruct",
      discipline: "queue",
      learnerOrder: ["C", "B", "A"],
    },
    conceptId: "queues",
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function modelFor(id: string): PlaygroundModel | undefined {
  return PLAYGROUND_MODELS.find((model) => model.id === id)
}

function boundedString(value: unknown, name: string, max = 5_000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`${name} must be a non-empty string of at most ${max} characters`)
  }
  return value
}

function parseInput(
  role: PolyWorkbenchRole,
  scenarioId: PolyWorkbenchScenarioId,
  raw: unknown,
): Record<string, unknown> {
  if (!isRecord(raw)) throw new Error("input must be an object")
  const scenario = SCENARIOS[scenarioId]
  if (role === "hint") {
    const priorHint = raw.priorHint
    return {
      ...scenario.hint,
      ...(priorHint === undefined ? {} : { priorHint: boundedString(priorHint, "input.priorHint", 600) }),
    }
  }
  const explanation = boundedString(raw.explanation, "input.explanation")
  if (role === "score") {
    return { conceptId: scenario.conceptId, explanation }
  }
  return {
    conceptId: scenario.conceptId,
    propositionId: boundedString(raw.propositionId, "input.propositionId", 16),
    explanation,
  }
}

export function parseWorkbenchRequest(raw: unknown): PolyWorkbenchRequest {
  if (!isRecord(raw)) throw new Error("Request must be an object")
  if (raw.role !== "hint" && raw.role !== "score" && raw.role !== "probe") {
    throw new Error("role is not supported")
  }
  if (raw.scenarioId !== "stacks" && raw.scenarioId !== "queues") {
    throw new Error("scenario is not supported")
  }
  if (typeof raw.model !== "string" || !modelFor(raw.model)) {
    throw new Error("Select an approved model")
  }
  return {
    role: raw.role,
    model: raw.model,
    scenarioId: raw.scenarioId,
    input: parseInput(raw.role, raw.scenarioId, raw.input),
  }
}

interface UsageTracker {
  completer: Completer
  usage(): CompletionUsage
  requestCount(): number
  attempts(): WorkbenchTraceAttempt[]
}

function trackUsage(completer: MeasuredCompleter): UsageTracker {
  let inputTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let completeUsage = true
  let count = 0
  const attempts: WorkbenchTraceAttempt[] = []

  return {
    completer: {
      async complete(request) {
        const result = await completer.complete(request)
        count += 1
        attempts.push({
          request: {
            system: request.system,
            user: request.user,
            model: request.model,
            ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          },
          rawResponse: result.content,
        })
        if (
          result.usage.inputTokens === null ||
          result.usage.outputTokens === null ||
          result.usage.totalTokens === null
        ) {
          completeUsage = false
        } else {
          inputTokens += result.usage.inputTokens
          outputTokens += result.usage.outputTokens
          totalTokens += result.usage.totalTokens
        }
        return result.content
      },
    },
    usage: () =>
      completeUsage
        ? { inputTokens, outputTokens, totalTokens }
        : { inputTokens: null, outputTokens: null, totalTokens: null },
    requestCount: () => count,
    attempts: () => attempts,
  }
}

function buildDecomposition(
  role: PolyWorkbenchRole,
  input: Record<string, unknown>,
  output: HintResult | ScoreResult | ProbeResult,
): WorkbenchDecomposition | null {
  if (role === "hint") return null
  const conceptId = (input as unknown as ScoreArgs).conceptId
  const rubric = rubricFor(conceptId)
  if (!rubric) return null
  const scoreById =
    role === "score"
      ? new Map((output as ScoreResult).scores.map((score) => [score.id, score.verdict]))
      : new Map<string, "covered" | "partial" | "missing">()
  const selectedProbeId =
    role === "score"
      ? (output as ScoreResult).weakest
      : (input as unknown as ProbeArgs).propositionId
  const propositions =
    role === "probe"
      ? rubric.propositions.filter((proposition) => proposition.id === selectedProbeId)
      : rubric.propositions
  return {
    conceptId,
    propositions: propositions.map((proposition) => ({
      id: proposition.id,
      text: proposition.text,
      verdict: scoreById.get(proposition.id) ?? null,
      probeFocus: proposition.probeFocus,
    })),
    selectedProbeId,
  }
}

export async function runWorkbenchRole(
  request: PolyWorkbenchRequest,
  deps: PolyWorkbenchDependencies,
): Promise<PolyWorkbenchResult> {
  const model = modelFor(request.model)
  if (!model) throw new Error("Select an approved model")

  const tracker = trackUsage(deps.createCompleter(request.model))
  const started = deps.nowMs()
  let output: HintResult | ScoreResult | ProbeResult
  if (request.role === "hint") {
    output = await generateHint(tracker.completer, request.model, request.input as unknown as HintArgs)
  } else if (request.role === "score") {
    output = (
      await scoreExplanationDiagnostic(
        tracker.completer,
        request.model,
        request.input as unknown as ScoreArgs,
      )
    ).result
  } else {
    output = await probeQuestion(
      tracker.completer,
      request.model,
      request.input as unknown as ProbeArgs,
    )
  }
  const usage = tracker.usage()
  return {
    role: request.role,
    model,
    output,
    durationMs: Math.max(0, Math.round((deps.nowMs() - started) * 100) / 100),
    requestCount: tracker.requestCount(),
    usage,
    estimatedCostUsd: estimateCostUsd(request.model, usage),
    diagnostics: {
      attempts: tracker.attempts(),
      decomposition: buildDecomposition(request.role, request.input, output),
    },
  }
}

function requireEmulator(): void {
  if (process.env.FUNCTIONS_EMULATOR !== "true") {
    throw new HttpsError(
      "failed-precondition",
      "Poly workbench is available only in the local emulator",
    )
  }
}

export const polyWorkbenchCatalog = onCall((): PlaygroundModel[] => {
  requireEmulator()
  return [...PLAYGROUND_MODELS]
})

export const polyWorkbenchRole = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<PolyWorkbenchResult> => {
    requireEmulator()
    let parsed: PolyWorkbenchRequest | undefined
    try {
      const parsedRequest = parseWorkbenchRequest(request.data)
      parsed = parsedRequest
      const runId = randomUUID()
      const apiKey = AI_API_KEY.value()
      return await runWorkbenchRole(parsedRequest, {
        nowMs: () => performance.now(),
        createCompleter: (model) =>
          createMeasuredCompleter(
            resolveProviderSettings(apiKey, {
              feature: "poly-workbench",
              role: parsedRequest.role,
              scenario: parsedRequest.scenarioId,
              candidate: model,
              experiment_run: runId,
            }),
          ),
      })
    } catch (error) {
      if (error instanceof HttpsError) throw error
      logger.error("polyWorkbenchRole failed", {
        feature: "poly-workbench",
        role: parsed?.role ?? "unknown",
        scenario: parsed?.scenarioId ?? "unknown",
        model: parsed?.model ?? "unknown",
        error: error instanceof Error ? error.name : "unknown",
      })
      throw new HttpsError("invalid-argument", "Invalid Poly workbench request")
    }
  },
)
