import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import { createCompleter, type Completer } from "./modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveTextModel,
} from "./modelConfig"

const HEALTH_SYSTEM = "You are a health check. Reply with exactly the single word: pong"
const HEALTH_USER = "ping"

export interface HealthResult {
  ok: boolean
  provider: string
  model: string
  reply: string
  uid: string | null
}

export async function runHealthCheck(
  completer: Completer,
  provider: string,
  model: string,
  uid: string | null,
): Promise<HealthResult> {
  const reply = await completer.complete({
    system: HEALTH_SYSTEM,
    user: HEALTH_USER,
    model,
  })
  return { ok: true, provider, model, reply: reply.trim(), uid }
}

export const polyHealthCheck = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<HealthResult> => {
    const uid = request.auth?.uid ?? null
    const settings = resolveProviderSettings(AI_API_KEY.value(), {
      feature: "health",
      user_id: uid ?? "anonymous",
    })
    const model = resolveTextModel("health")
    try {
      return await runHealthCheck(
        createCompleter(settings),
        settings.provider,
        model,
        uid,
      )
    } catch (error) {
      logger.error("polyHealthCheck failed", {
        provider: settings.provider,
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      throw new HttpsError("internal", "Model health check failed")
    }
  },
)
