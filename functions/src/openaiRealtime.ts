import type { RealtimeTokenMinter } from "./modelProvider"

const OPENAI_REALTIME_SECRETS_URL =
  "https://api.openai.com/v1/realtime/client_secrets"

export function createOpenAIRealtimeTokenMinter(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): RealtimeTokenMinter {
  return {
    async mint(model) {
      const response = await fetchImpl(OPENAI_REALTIME_SECRETS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          session: {
            type: "transcription",
            audio: {
              input: {
                transcription: { model },
                turn_detection: { type: "server_vad" },
              },
            },
          },
        }),
      })
      if (!response.ok) {
        throw new Error(`realtime token mint failed: ${response.status}`)
      }
      const data = (await response.json()) as {
        value?: string
        expires_at?: number
      }
      if (!data.value) {
        throw new Error("realtime token mint returned no client secret value")
      }
      return { value: data.value, expiresAt: data.expires_at ?? 0 }
    },
  }
}
