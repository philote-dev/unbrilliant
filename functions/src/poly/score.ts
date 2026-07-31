import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import { createCompleter, type Completer } from "../modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveTextModel,
} from "../modelConfig"
import { rubricFor } from "./rubrics"
import { Rubric } from "./types"

export type Verdict = "covered" | "partial" | "missing"
export interface PropScore {
  id: string
  verdict: Verdict
}
export interface ScoreResult {
  scores: PropScore[]
  weakest: string | null
}
export interface ScoreDiagnostic {
  result: ScoreResult
  parseable: boolean
}
export interface ScoreArgs {
  conceptId: string
  explanation: string
}

const VERDICTS: Verdict[] = ["covered", "partial", "missing"]

const SYSTEM =
  "You evaluate a learner's free-text explanation of a concept against a rubric of " +
  "propositions. Score each proposition independently using only evidence the learner explicitly " +
  "states. Do not infer one proposition from another, even when they are logically related. " +
  "Mechanics alone are not partial evidence for an order rule, and an order rule alone is not " +
  "partial evidence for mechanics. " +
  "Mark covered when the learner clearly conveys that proposition in any wording, analogy, or " +
  "example. Mark partial when the learner gestures toward it but leaves the relationship vague. " +
  "Mark missing when it is absent or when the learner contradicts it. A contradiction always " +
  "overrides matching vocabulary. Do not require exact terminology. Return every rubric ID " +
  'exactly once in ONLY JSON of the form {"scores":[{"id":"P1","verdict":"covered"}],' +
  '"weakest":"P2"}. Never include the rubric text.'

// A self-explanation is short; cap it so a public, unauthenticated caller can't
// push a huge prompt to the model.
const MAX_EXPLANATION = 5000

function buildUser(rubric: Rubric, explanation: string): string {
  const rubricText = rubric.propositions.map((p) => `${p.id}: ${p.text}`).join("\n")
  return `Concept: ${rubric.conceptId}\nRubric:\n${rubricText}\nLearner explanation: ${explanation}`
}

function extractJson(raw: string): unknown {
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error("no json")
  return JSON.parse(raw.slice(start, end + 1))
}

function normalize(rubric: Rubric, parsed: unknown): ScoreResult {
  const obj = parsed as { scores?: unknown; weakest?: unknown }
  const byId = new Map<string, Verdict>()
  if (Array.isArray(obj.scores)) {
    for (const s of obj.scores as Array<{ id?: unknown; verdict?: unknown }>) {
      if (typeof s?.id === "string" && VERDICTS.includes(s.verdict as Verdict)) {
        byId.set(s.id, s.verdict as Verdict)
      }
    }
  }
  // Omitted or invalid rows are unknown evidence, never fabricated coverage.
  const scores: PropScore[] = rubric.propositions.map((p) => ({
    id: p.id,
    verdict: byId.get(p.id) ?? "missing",
  }))
  const claimed = typeof obj.weakest === "string" ? obj.weakest : null
  const claimedScore = scores.find((s) => s.id === claimed)
  const weakest =
    claimedScore && claimedScore.verdict !== "covered"
      ? claimed
      : (scores.find((s) => s.verdict === "missing")?.id ??
        scores.find((s) => s.verdict === "partial")?.id ??
        null)
  return { scores, weakest }
}

function guardedOrderVerdict(
  conceptId: string,
  explanation: string,
): Verdict | null {
  const text = explanation.toLowerCase()
  if (conceptId === "stacks") {
    const contradiction =
      /\b(?:fifo|first\s+in[\s,-]+first\s+out)\b/.test(text) ||
      /\boldest\b[^.!?]{0,100}\b(?:first|before)\b/.test(text)
    if (contradiction) return "missing"
    const explicitOrder =
      /\b(?:lifo|last\s+in[\s,-]+first\s+out|first\s+in[\s,-]+last\s+out)\b/.test(
        text,
      ) ||
      /\blast\b.{0,40}\bin\b.{0,40}\bfirst\b.{0,40}\bout\b/.test(text) ||
      /\b(?:newest|most recent|latest)\b[^.!?]{0,100}\b(?:first|before)\b/.test(
        text,
      ) ||
      /\b(?:first|before)\b[^.!?]{0,100}\b(?:newest|most recent|latest)\b/.test(
        text,
      )
    return explicitOrder ? null : "missing"
  }
  if (conceptId === "queues") {
    const contradiction =
      /\b(?:lifo|last\s+in[\s,-]+first\s+out|first\s+in[\s,-]+last\s+out)\b/.test(
        text,
      ) ||
      /\b(?:newest|latest|last arrival)\b[^.!?]{0,100}\b(?:first|before)\b/.test(
        text,
      )
    if (contradiction) return "missing"
    const explicitOrder =
      /\b(?:fifo|first\s+in[\s,-]+first\s+out|same order|arrival order|earliest|oldest|longest waiting)\b/.test(
        text,
      ) ||
      /\bfirst\b.{0,40}\b(?:added|arrived|joined)\b.{0,80}\bfirst\b.{0,40}\b(?:removed|leave|served)\b/.test(
        text,
      ) ||
      /\b(?:line|queue)\b[^.!?]{0,160}\bfront\b[^.!?]{0,40}\bfirst\b[^.!?]{0,160}\b(?:new|arriv|join)\w*\b[^.!?]{0,40}\bback\b/.test(
        text,
      )
    return explicitOrder ? null : "missing"
  }
  return null
}

function applyDeterministicGuards(
  rubric: Rubric,
  explanation: string,
  result: ScoreResult,
): ScoreResult {
  const guardedVerdict = guardedOrderVerdict(rubric.conceptId, explanation)
  if (!guardedVerdict) return result
  const scores = result.scores.map((score) =>
    score.id === "P1" ? { ...score, verdict: guardedVerdict } : score,
  )
  return {
    scores,
    weakest:
      scores.find((score) => score.verdict === "missing")?.id ??
      scores.find((score) => score.verdict === "partial")?.id ??
      null,
  }
}

export async function scoreExplanationDiagnostic(
  completer: Completer,
  model: string,
  args: ScoreArgs,
): Promise<ScoreDiagnostic> {
  const rubric = rubricFor(args.conceptId)
  if (!rubric) {
    return {
      result: { scores: [], weakest: null },
      parseable: true,
    }
  }
  const raw = await completer.complete({
    system: SYSTEM,
    user: buildUser(rubric, (args.explanation ?? "").slice(0, MAX_EXPLANATION)),
    model,
    temperature: 0,
  })
  try {
    const explanation = (args.explanation ?? "").slice(0, MAX_EXPLANATION)
    return {
      result: applyDeterministicGuards(
        rubric,
        explanation,
        normalize(rubric, extractJson(raw)),
      ),
      parseable: true,
    }
  } catch {
    return {
      result: { scores: [], weakest: null },
      parseable: false,
    }
  }
}

export async function scoreExplanation(
  completer: Completer,
  model: string,
  args: ScoreArgs,
): Promise<ScoreResult> {
  return (await scoreExplanationDiagnostic(completer, model, args)).result
}

export const polyScore = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<ScoreResult> => {
    let provider = "unknown"
    let model = "unknown"
    try {
      const settings = resolveProviderSettings(AI_API_KEY.value(), {
        feature: "score",
        user_id: request.auth?.uid ?? "anonymous",
      })
      provider = settings.provider
      model = resolveTextModel("score")
      return await scoreExplanation(
        createCompleter(settings),
        model,
        request.data as ScoreArgs,
      )
    } catch (error) {
      logger.error("polyScore failed", {
        feature: "score",
        provider,
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { scores: [], weakest: null }
    }
  },
)
