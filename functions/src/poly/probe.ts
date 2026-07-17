import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import { createCompleter, type Completer } from "../modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveTextModel,
} from "../modelConfig"
import { rubricFor, propositionsByIds } from "./rubrics"
import { findGiveaway } from "./verifier"
import { Proposition } from "./types"

export interface ProbeArgs {
  conceptId: string
  propositionId: string
  explanation: string
}

export interface ProbeResult {
  question: string | null
}

const BASE_SYSTEM =
  "You are Poly, a warm and encouraging tutor. The learner has conveyed most of the idea " +
  "but is missing one piece. Open with a short, genuine encouragement (for example " +
  '"You\'re almost there!" or "So close, let\'s get that last piece"), then ask ONE short, ' +
  "specific question that builds on the learner's own words and gently leads them toward the " +
  "missing idea. NEVER state the idea and NEVER use its key terms. Keep it to two sentences, " +
  "and keep the tone kind."

const STRICTER =
  "Your previous question revealed too much. Keep the warm encouragement, but ask a more " +
  "indirect question: do not use the idea's key terms. "

// A learner explanation is short; cap it so a public, unauthenticated caller
// can't push a huge prompt to the model.
const MAX_EXPLANATION = 5000

function buildUser(missing: Proposition, explanation: string): string {
  return (
    `Missing proposition: ${missing.text}\n` +
    `Their last explanation: ${explanation}\n` +
    "Write the question."
  )
}

export async function probeQuestion(
  completer: Completer,
  model: string,
  args: ProbeArgs,
): Promise<ProbeResult> {
  const rubric = rubricFor(args.conceptId)
  if (!rubric) return { question: null }
  const [missing] = propositionsByIds(rubric, [args.propositionId])
  if (!missing) return { question: null }
  const withheld = [missing]
  const user = buildUser(missing, (args.explanation ?? "").slice(0, MAX_EXPLANATION))

  const first = (await completer.complete({ system: BASE_SYSTEM, user, model })).trim()
  if (findGiveaway(first, withheld).ok) return { question: first || null }

  const second = (
    await completer.complete({ system: STRICTER + BASE_SYSTEM, user, model })
  ).trim()
  if (findGiveaway(second, withheld).ok) return { question: second || null }

  return { question: null }
}

export const polyProbe = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<ProbeResult> => {
    let provider = "unknown"
    let model = "unknown"
    try {
      const settings = resolveProviderSettings(AI_API_KEY.value(), {
        feature: "probe",
        user_id: request.auth?.uid ?? "anonymous",
      })
      provider = settings.provider
      model = resolveTextModel("probe")
      return await probeQuestion(
        createCompleter(settings),
        model,
        request.data as ProbeArgs,
      )
    } catch (error) {
      logger.error("polyProbe failed", {
        feature: "probe",
        provider,
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { question: null }
    }
  },
)
