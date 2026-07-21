import { randomUUID } from "node:crypto"
import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import {
  createMeasuredCompleter,
  type CompletionUsage,
  type MeasuredCompleter,
} from "./modelProvider"
import { AI_API_KEY, resolveProviderSettings } from "./modelConfig"
import { EVAL_FIXTURES } from "./eval/fixtures"
import { validateScore, validateShortText, type Validation } from "./eval/validators"
import type { EvalFeature } from "./eval/types"
import { generateHint, type HintArgs } from "./poly/hint"
import { probeQuestion, type ProbeArgs } from "./poly/probe"
import { scoreExplanationDiagnostic, type ScoreArgs } from "./poly/score"

export interface PlaygroundModel {
  id: string
  label: string
  inputUsdPerMillion: number
  outputUsdPerMillion: number
  priceReference: string
}

/**
 * Public reference prices, reviewed on 2026-07-17. They are deliberately not
 * presented as TrueFoundry invoices because gateway routing and company pricing
 * can differ from provider list prices.
 */
export const PLAYGROUND_MODELS: readonly PlaygroundModel[] = [
  {
    id: "openai-group/gpt-5.4-nano",
    label: "GPT-5.4 nano",
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 1.25,
    priceReference: "OpenAI list price",
  },
  {
    id: "openai-group/gpt-5.4-mini",
    label: "GPT-5.4 mini",
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 4.5,
    priceReference: "OpenAI list price",
  },
  {
    id: "gemini-group/gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    inputUsdPerMillion: 1.5,
    outputUsdPerMillion: 9,
    priceReference: "Google AI list price",
  },
  {
    id: "claude-group/claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 5,
    priceReference: "Anthropic list price",
  },
  {
    id: "bedrock-oss-group/deepseek-v3.2",
    label: "DeepSeek V3.2",
    inputUsdPerMillion: 0.28,
    outputUsdPerMillion: 0.42,
    priceReference: "DeepSeek reference price",
  },
  {
    id: "aws-bedrock/qwen.qwen3-32b-v1-0",
    label: "Qwen3 32B",
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 0.78,
    priceReference: "AWS Bedrock US list price",
  },
  {
    id: "aws-bedrock/mistral.ministral-3-3b-instruct",
    label: "Ministral 3 3B",
    inputUsdPerMillion: 0.1,
    outputUsdPerMillion: 0.1,
    priceReference: "AWS Bedrock list price",
  },
]

type PlaygroundInput = HintArgs | ScoreArgs | ProbeArgs

export interface ComparisonRequest {
  feature: EvalFeature
  fixtureId: string
  models: string[]
  input: PlaygroundInput
}

export interface ComparisonResult {
  model: PlaygroundModel
  output: string
  passed: boolean
  reasons: string[]
  durationMs: number
  usage: CompletionUsage
  requestCount: number
  estimatedCostUsd: number | null
}

function modelFor(id: string): PlaygroundModel | undefined {
  return PLAYGROUND_MODELS.find((model) => model.id === id)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function requiredString(value: unknown, name: string, max = 5_000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`${name} must be a non-empty string of at most ${max} characters`)
  }
  return value
}

function stringArray(value: unknown, name: string, maxItems: number, maxLength: number): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > maxItems ||
    value.some((entry) => typeof entry !== "string" || !entry.trim() || entry.length > maxLength)
  ) {
    throw new Error(`${name} must contain between one and ${maxItems} short strings`)
  }
  return value as string[]
}

function parseInput(feature: EvalFeature, input: unknown): PlaygroundInput {
  if (!isRecord(input)) throw new Error("input must be an object")
  if (feature === "hint") {
    const discipline = requiredString(input.discipline, "input.discipline", 16)
    if (!["stack", "queue", "array"].includes(discipline)) {
      throw new Error("input.discipline is not supported")
    }
    return {
      stageId: requiredString(input.stageId, "input.stageId", 80),
      skill: requiredString(input.skill, "input.skill", 80),
      discipline: discipline as HintArgs["discipline"],
      learnerOrder: stringArray(input.learnerOrder, "input.learnerOrder", 32, 120),
    }
  }
  if (feature === "score") {
    return {
      conceptId: requiredString(input.conceptId, "input.conceptId", 32),
      explanation: requiredString(input.explanation, "input.explanation"),
    }
  }
  return {
    conceptId: requiredString(input.conceptId, "input.conceptId", 32),
    propositionId: requiredString(input.propositionId, "input.propositionId", 16),
    explanation: requiredString(input.explanation, "input.explanation"),
  }
}

export function parseComparisonRequest(raw: unknown): ComparisonRequest {
  if (!isRecord(raw)) throw new Error("Request must be an object")
  const feature = raw.feature
  if (feature !== "hint" && feature !== "score" && feature !== "probe") {
    throw new Error("feature is not supported")
  }
  const fixtureId = requiredString(raw.fixtureId, "fixtureId", 80)
  const fixture = EVAL_FIXTURES.find(
    (candidate) => candidate.id === fixtureId && candidate.feature === feature,
  )
  if (!fixture) throw new Error("fixtureId does not match the selected feature")
  if (!Array.isArray(raw.models) || raw.models.length < 1 || raw.models.length > 4) {
    throw new Error("Select between one and four approved models")
  }
  const models = raw.models.map((model) => requiredString(model, "model", 200))
  if (new Set(models).size !== models.length || models.some((model) => !modelFor(model))) {
    throw new Error("Select between one and four approved models")
  }
  return { feature, fixtureId, models, input: parseInput(feature, raw.input) }
}

export function estimateCostUsd(
  modelId: string,
  usage: Pick<CompletionUsage, "inputTokens" | "outputTokens">,
): number | null {
  const model = modelFor(modelId)
  if (!model || usage.inputTokens === null || usage.outputTokens === null) return null
  return (
    (usage.inputTokens * model.inputUsdPerMillion + usage.outputTokens * model.outputUsdPerMillion) /
    1_000_000
  )
}

function durationMs(started: number, ended: number): number {
  return Math.max(0, Math.round((ended - started) * 100) / 100)
}

interface UsageTracker {
  completer: { complete: (request: Parameters<MeasuredCompleter["complete"]>[0]) => Promise<string> }
  usage(): CompletionUsage
  requestCount(): number
}

function trackUsage(completer: MeasuredCompleter): UsageTracker {
  let inputTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let completeUsage = true
  let count = 0
  return {
    completer: {
      async complete(request) {
        const result = await completer.complete(request)
        count += 1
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
  }
}

function evaluate(
  feature: EvalFeature,
  input: PlaygroundInput,
  expected: Record<string, string>,
  completer: UsageTracker["completer"],
  model: string,
): Promise<{ output: string; validation: Validation }> {
  if (feature === "hint") {
    return generateHint(completer, model, input as HintArgs).then((result) => ({
      output: result.hint ?? "(No safe hint returned.)",
      validation: validateShortText(result.hint, Number(expected.maxSentences)),
    }))
  }
  if (feature === "score") {
    return scoreExplanationDiagnostic(completer, model, input as ScoreArgs).then((result) => ({
      output: JSON.stringify(result.result, null, 2),
      validation: result.parseable
        ? validateScore(result.result, expected)
        : { passed: false, reasons: ["unparseable response"] },
    }))
  }
  return probeQuestion(completer, model, input as ProbeArgs).then((result) => ({
    output: result.question ?? "(No safe question returned.)",
    validation: validateShortText(result.question, Number(expected.maxSentences)),
  }))
}

export interface PlaygroundDependencies {
  nowMs(): number
  createCompleter(model: string): MeasuredCompleter
}

export async function runComparison(
  request: ComparisonRequest,
  deps: PlaygroundDependencies,
): Promise<ComparisonResult[]> {
  const fixture = EVAL_FIXTURES.find((candidate) => candidate.id === request.fixtureId)
  if (!fixture) throw new Error("Unknown fixture")
  return Promise.all(
    request.models.map(async (modelId) => {
      const model = modelFor(modelId)
      if (!model) throw new Error("Unapproved model")
      const tracker = trackUsage(deps.createCompleter(modelId))
      const started = deps.nowMs()
      const result = await evaluate(
        request.feature,
        request.input,
        fixture.expected,
        tracker.completer,
        modelId,
      )
      const ended = deps.nowMs()
      const usage = tracker.usage()
      return {
        model,
        output: result.output,
        passed: result.validation.passed,
        reasons: result.validation.reasons,
        durationMs: durationMs(started, ended),
        usage,
        requestCount: tracker.requestCount(),
        estimatedCostUsd: estimateCostUsd(modelId, usage),
      }
    }),
  )
}

export const polyModelCompare = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<ComparisonResult[]> => {
    if (process.env.FUNCTIONS_EMULATOR !== "true") {
      throw new HttpsError("failed-precondition", "Model comparison is available only in the local emulator")
    }
    let models: string[] = []
    try {
      const comparison = parseComparisonRequest(request.data)
      models = comparison.models
      const runId = randomUUID()
      const apiKey = AI_API_KEY.value()
      return await runComparison(comparison, {
        nowMs: () => performance.now(),
        createCompleter: (model) =>
          createMeasuredCompleter(
            resolveProviderSettings(apiKey, {
              feature: "model-playground",
              candidate: model,
              fixture: comparison.fixtureId,
              experiment_run: runId,
            }),
          ),
      })
    } catch (error) {
      logger.error("polyModelCompare failed", {
        feature: "model-playground",
        models,
        error: error instanceof Error ? error.name : "unknown",
      })
      if (error instanceof HttpsError) throw error
      throw new HttpsError("invalid-argument", "Invalid model playground request")
    }
  },
)
