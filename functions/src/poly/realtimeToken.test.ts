import { logger } from "firebase-functions"
import { afterEach, describe, it, expect, vi } from "vitest"
import { createRealtimeToken, polyRealtimeToken } from "./realtimeToken"
import type { RealtimeTokenMinter } from "../modelProvider"

const { createMinterMock } = vi.hoisted(() => ({
  createMinterMock: vi.fn(),
}))

vi.mock("../openaiRealtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../openaiRealtime")>()),
  createOpenAIRealtimeTokenMinter: createMinterMock,
}))

const originalEnv = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_REALTIME_API_KEY: process.env.OPENAI_REALTIME_API_KEY,
  OPENAI_REALTIME_MODEL: process.env.OPENAI_REALTIME_MODEL,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  createMinterMock.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function endpointSecrets(
  callable: unknown,
): Array<{ key: string }> | undefined {
  return (
    callable as {
      __endpoint?: {
        secretEnvironmentVariables?: Array<{ key: string }>
      }
    }
  ).__endpoint?.secretEnvironmentVariables
}

describe("createRealtimeToken", () => {
  it("returns the token, expiry, and model from the minter", async () => {
    const minter: RealtimeTokenMinter = {
      mint: vi.fn().mockResolvedValue({ value: "ek_abc", expiresAt: 123 }),
    }

    const out = await createRealtimeToken(minter, "gpt-4o-transcribe")

    expect(out).toEqual({ token: "ek_abc", expiresAt: 123, model: "gpt-4o-transcribe" })
    expect(minter.mint).toHaveBeenCalledWith("gpt-4o-transcribe")
  })
})

describe("polyRealtimeToken callable", () => {
  it("uses only the dedicated direct Realtime credential", async () => {
    delete process.env.OPENAI_API_KEY
    process.env.OPENAI_REALTIME_API_KEY = "direct-realtime-test-key"
    process.env.OPENAI_REALTIME_MODEL = "direct-realtime-model"
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          value: "legacy-ephemeral-test-value",
          expires_at: 123,
        }),
      }),
    )
    const minter: RealtimeTokenMinter = {
      mint: vi.fn().mockResolvedValue({
        value: "ephemeral-test-value",
        expiresAt: 123,
      }),
    }
    createMinterMock.mockReturnValue(minter)

    const result = await polyRealtimeToken.run({} as Parameters<
      typeof polyRealtimeToken.run
    >[0])

    expect(endpointSecrets(polyRealtimeToken)).toEqual([
      { key: "OPENAI_REALTIME_API_KEY" },
    ])
    expect(createMinterMock).toHaveBeenCalledWith("direct-realtime-test-key")
    expect(minter.mint).toHaveBeenCalledWith("direct-realtime-model")
    expect(result).toEqual({
      token: "ephemeral-test-value",
      expiresAt: 123,
      model: "direct-realtime-model",
    })
  })

  it("contains direct Realtime failures with safe diagnostics", async () => {
    process.env.OPENAI_REALTIME_API_KEY = "direct-realtime-test-key"
    process.env.OPENAI_REALTIME_MODEL = "direct-realtime-model"
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          value: "legacy-ephemeral-test-value",
          expires_at: 123,
        }),
      }),
    )
    createMinterMock.mockImplementation(() => {
      throw new TypeError("provider detail")
    })
    const errorLog = vi.spyOn(logger, "error").mockImplementation(() => undefined)

    const result = await polyRealtimeToken.run({} as Parameters<
      typeof polyRealtimeToken.run
    >[0])

    expect(result).toEqual({ token: null, expiresAt: null, model: null })
    expect(errorLog).toHaveBeenCalledWith("polyRealtimeToken failed", {
      feature: "realtime",
      provider: "openai",
      model: "direct-realtime-model",
      error: "TypeError",
    })
  })
})
