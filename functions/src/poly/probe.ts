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
  "You are Poly, a warm and precise tutor. A learner's explanation is missing one specific " +
  "dimension. Acknowledge their effort neutrally, then ask ONE short question about only that " +
  "missing dimension. Do not claim an incorrect answer is correct. Do not repeat a question " +
  "their explanation already answers. Follow the authored focus exactly. NEVER state the " +
  "missing idea and NEVER use its answer terms. Keep it to two sentences. Use plain " +
  "punctuation and never use an em dash."

const STRICTER =
  "Your previous question revealed too much. Keep the warm encouragement, but ask a more " +
  "indirect question: do not use the idea's key terms. "

// A learner explanation is short; cap it so a public, unauthenticated caller
// can't push a huge prompt to the model.
const MAX_EXPLANATION = 5000

function buildUser(missing: Proposition, explanation: string): string {
  return (
    `Missing proposition: ${missing.text}\n` +
    `Authored focus: ${missing.probeFocus}\n` +
    `Their last explanation: ${explanation}\n` +
    "Write the question."
  )
}

function cleanQuestion(value: string): string {
  return value.replace(/\s*[\u2013\u2014]\s*/g, ", ").trim()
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

  const first = cleanQuestion(await completer.complete({ system: BASE_SYSTEM, user, model }))
  if (findGiveaway(first, withheld).ok) return { question: first || null }

  const second = cleanQuestion(
    await completer.complete({ system: STRICTER + BASE_SYSTEM, user, model }),
  )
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
