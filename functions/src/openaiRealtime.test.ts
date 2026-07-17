import { describe, expect, it, vi } from "vitest"
import { createOpenAIRealtimeTokenMinter } from "./openaiRealtime"

describe("createOpenAIRealtimeTokenMinter", () => {
  it("mints a transcription session and returns the ephemeral client secret", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ value: "ephemeral-value", expires_at: 1799999999 }),
    })
    const minter = createOpenAIRealtimeTokenMinter(
      "direct-secret",
      fetchImpl as unknown as typeof fetch,
    )

    const output = await minter.mint("gpt-4o-transcribe")

    expect(output).toEqual({
      value: "ephemeral-value",
      expiresAt: 1799999999,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(String(url)).toBe(
      "https://api.openai.com/v1/realtime/client_secrets",
    )
    expect(init.method).toBe("POST")
    expect(init.headers.Authorization).toBe("Bearer direct-secret")
    const body = JSON.parse(init.body)
    expect(body.session.type).toBe("transcription")
    expect(body.session.audio.input.transcription.model).toBe(
      "gpt-4o-transcribe",
    )
    expect(body.session.audio.input.turn_detection.type).toBe("server_vad")
  })

  it("reports only the status when the mint response is not ok", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 401 })
    const minter = createOpenAIRealtimeTokenMinter(
      "direct-secret",
      fetchImpl as unknown as typeof fetch,
    )

    await expect(minter.mint("gpt-4o-transcribe")).rejects.toThrow(
      "realtime token mint failed: 401",
    )
  })

  it("uses fail-safe wording when no token value is returned", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    })
    const minter = createOpenAIRealtimeTokenMinter(
      "direct-secret",
      fetchImpl as unknown as typeof fetch,
    )

    await expect(minter.mint("gpt-4o-transcribe")).rejects.toThrow(
      "realtime token mint returned no client secret value",
    )
  })
})
