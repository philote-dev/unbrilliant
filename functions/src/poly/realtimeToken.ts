import { logger } from "firebase-functions"
import { onCall } from "firebase-functions/https"
import type { RealtimeTokenMinter } from "../modelProvider"
import { createOpenAIRealtimeTokenMinter } from "../openaiRealtime"
import {
  OPENAI_REALTIME_API_KEY,
  resolveRealtimeModel,
} from "../modelConfig"

export interface RealtimeTokenResponse {
  token: string | null
  expiresAt: number | null
  model: string | null
}

export async function createRealtimeToken(
  minter: RealtimeTokenMinter,
  model: string,
): Promise<RealtimeTokenResponse> {
  const result = await minter.mint(model)
  return { token: result.value, expiresAt: result.expiresAt, model }
}

export const polyRealtimeToken = onCall(
  { secrets: [OPENAI_REALTIME_API_KEY] },
  async (): Promise<RealtimeTokenResponse> => {
    let model = "unknown"
    try {
      model = resolveRealtimeModel()
      const minter = createOpenAIRealtimeTokenMinter(
        OPENAI_REALTIME_API_KEY.value(),
      )
      return await createRealtimeToken(minter, model)
    } catch (error) {
      logger.error("polyRealtimeToken failed", {
        feature: "realtime",
        provider: "openai",
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { token: null, expiresAt: null, model: null }
    }
  },
)
