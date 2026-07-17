import type { ScoreResult } from "../poly/score"
import type { EvalAttempt, ModelSummary } from "./types"

export interface Validation {
  passed: boolean
  reasons: string[]
}

export function validateScore(
  result: ScoreResult,
  expected: Record<string, string>,
): Validation {
  const actual = new Map(result.scores.map((score) => [score.id, score.verdict]))
  const reasons = Object.entries(expected)
    .filter(([id, verdict]) => actual.get(id) !== verdict)
    .map(
      ([id, verdict]) =>
        `${id}: expected ${verdict}, received ${actual.get(id) ?? "missing"}`,
    )
  return { passed: reasons.length === 0, reasons }
}

export function validateShortText(
  value: string | null,
  maxSentences: number,
): Validation {
  if (!value?.trim()) return { passed: false, reasons: ["empty result"] }
  const sentences = value.split(/[.!?]+/).filter((part) => part.trim()).length
  return sentences <= maxSentences
    ? { passed: true, reasons: [] }
    : {
        passed: false,
        reasons: [
          `expected at most ${maxSentences} sentences, received ${sentences}`,
        ],
      }
}

export function percentile95(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * 0.95) - 1]
}

export function summarizeAttempts(attempts: EvalAttempt[]): ModelSummary[] {
  const grouped = new Map<string, EvalAttempt[]>()
  for (const attempt of attempts) {
    const modelAttempts = grouped.get(attempt.model) ?? []
    modelAttempts.push(attempt)
    grouped.set(attempt.model, modelAttempts)
  }

  return [...grouped.entries()].map(([model, modelAttempts]) => {
    const passed = modelAttempts.filter((attempt) => attempt.passed).length
    return {
      model,
      attempts: modelAttempts.length,
      passed,
      passRate: passed / modelAttempts.length,
      p95DurationMs: percentile95(
        modelAttempts.map((attempt) => attempt.durationMs),
      ),
      inputTokens: modelAttempts.reduce(
        (total, attempt) => total + (attempt.inputTokens ?? 0),
        0,
      ),
      outputTokens: modelAttempts.reduce(
        (total, attempt) => total + (attempt.outputTokens ?? 0),
        0,
      ),
      reportedCostUsd: modelAttempts.some(
        (attempt) => typeof attempt.costUsd !== "number",
      )
        ? null
        : modelAttempts.reduce(
            (total, attempt) => total + (attempt.costUsd ?? 0),
            0,
          ),
    }
  })
}
