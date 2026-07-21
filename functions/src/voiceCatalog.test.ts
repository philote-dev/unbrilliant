import { afterEach, describe, expect, it, vi } from "vitest"
import {
  filterAuthorizedVoiceCapabilities,
  formatReferencePrice,
  parseGatewayModelIds,
  polyVoiceCatalog,
  resolveVoiceModelRequest,
  validateVoiceCapabilityRegistry,
  VOICE_CAPABILITY_REGISTRY,
  type VoiceCapabilityRecord,
} from "./voiceCatalog"
import * as functionsIndex from "./index"

const originalEnv = {
  AI_API_KEY: process.env.AI_API_KEY,
  AI_BASE_URL: process.env.AI_BASE_URL,
  AI_PROVIDER: process.env.AI_PROVIDER,
  FUNCTIONS_EMULATOR: process.env.FUNCTIONS_EMULATOR,
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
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

describe("voice capability registry", () => {
  it("parses unique model IDs from the gateway catalog payload", () => {
    expect(
      parseGatewayModelIds({
        data: [
          { id: "openai-group/whisper-1" },
          { id: "openai-group/whisper-1" },
          { id: "gemini-group/gemini-2.5-flash-preview-tts" },
          { missing: "id" },
        ],
      }),
    ).toEqual(
      new Set([
        "openai-group/whisper-1",
        "gemini-group/gemini-2.5-flash-preview-tts",
      ]),
    )
  })

  it("rejects capability records without endpoint-specific audio requirements", () => {
    const invalid: VoiceCapabilityRecord = {
      ...VOICE_CAPABILITY_REGISTRY[0],
      audio: {},
    }

    expect(() => validateVoiceCapabilityRegistry([invalid])).toThrow(
      "must declare required audio settings",
    )
  })

  it("returns only currently authorized and verified voice models", () => {
    const catalog = filterAuthorizedVoiceCapabilities(
      VOICE_CAPABILITY_REGISTRY,
      new Set([
        "whisper-1",
        "openai-group/whisper-1",
        "gemini-group/gemini-2.5-flash-preview-tts",
      ]),
    )

    expect(catalog).toEqual([
      expect.objectContaining({
        modelId: "whisper-1",
        capability: "batch_stt",
        verification: "verified",
      }),
      expect.objectContaining({
        modelId: "openai-group/whisper-1",
        capability: "batch_stt",
        verification: "verified",
      }),
    ])
  })

  it("formats known reference cost and reports unavailable costs honestly", () => {
    expect(
      formatReferencePrice({
        amountUsd: 0.006,
        unit: "audio minute",
      }),
    ).toBe("$0.006 / audio minute")
    expect(
      formatReferencePrice({
        amountUsd: null,
        unit: "audio minute",
      }),
    ).toBe("Unavailable")
  })

  it("keeps endpoint-rejected TTS aliases unavailable without fabricating a Realtime candidate", () => {
    expect(
      VOICE_CAPABILITY_REGISTRY.filter(
        (record) => record.verification === "rejected",
      ).map((record) => `${record.capability}:${record.modelId}`),
    ).toEqual([
      "tts:gemini-2.5-flash-preview-tts",
      "tts:gemini-2.5-pro-preview-tts",
      "tts:gemini-group/gemini-2.5-flash-preview-tts",
      "tts:gemini-group/gemini-2.5-pro-preview-tts",
    ])
    expect(
      VOICE_CAPABILITY_REGISTRY.filter(
        (record) => record.capability === "realtime",
      ),
    ).toEqual([])
  })

  it("allows only verified capability-matched model overrides in the emulator", () => {
    process.env.FUNCTIONS_EMULATOR = "true"
    expect(
      resolveVoiceModelRequest(
        "batch_stt",
        "openai-group/whisper-1",
        "configured-default",
      ),
    ).toBe("openai-group/whisper-1")
    expect(() =>
      resolveVoiceModelRequest(
        "tts",
        "gemini-group/gemini-2.5-flash-preview-tts",
        "configured-default",
      ),
    ).toThrow("not a verified tts candidate")

    process.env.FUNCTIONS_EMULATOR = "false"
    expect(() =>
      resolveVoiceModelRequest(
        "batch_stt",
        "openai-group/whisper-1",
        "configured-default",
      ),
    ).toThrow("available only in the local emulator")
  })
})

describe("polyVoiceCatalog callable", () => {
  it("exports the catalog callable from the Functions entrypoint", () => {
    expect(functionsIndex.polyVoiceCatalog).toBe(polyVoiceCatalog)
  })

  it("is emulator-only and returns only gateway-authorized verified models", async () => {
    process.env.FUNCTIONS_EMULATOR = "true"
    process.env.AI_API_KEY = "gateway-test-key"
    process.env.AI_BASE_URL = "https://gateway.test/api/llm"
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: "openai-group/whisper-1" },
            { id: "gemini-group/gemini-2.5-flash-preview-tts" },
          ],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const result = await polyVoiceCatalog.run(
      {} as Parameters<typeof polyVoiceCatalog.run>[0],
    )

    expect(endpointSecrets(polyVoiceCatalog)).toEqual([{ key: "AI_API_KEY" }])
    expect(fetchMock).toHaveBeenCalledWith(
      "https://gateway.test/api/llm/models",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer gateway-test-key",
        }),
        signal: expect.any(AbortSignal),
      }),
    )
    expect(result).toEqual({
      candidates: [
        expect.objectContaining({
          modelId: "openai-group/whisper-1",
          capability: "batch_stt",
          productionDefault: true,
        }),
      ],
      productionDefaults: {
        tts: null,
        batch_stt: "openai-group/whisper-1",
        realtime: null,
      },
    })
  })

  it("rejects catalog access outside the Functions emulator", async () => {
    process.env.FUNCTIONS_EMULATOR = "false"

    await expect(
      polyVoiceCatalog.run(
        {} as Parameters<typeof polyVoiceCatalog.run>[0],
      ),
    ).rejects.toMatchObject({ code: "failed-precondition" })
  })

  it("does not send a direct-provider key to any catalog endpoint", async () => {
    process.env.FUNCTIONS_EMULATOR = "true"
    process.env.AI_PROVIDER = "openai"
    process.env.AI_API_KEY = "direct-provider-test-key"
    delete process.env.AI_BASE_URL
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: "whisper-1" }] }), {
        status: 200,
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    await expect(
      polyVoiceCatalog.run(
        {} as Parameters<typeof polyVoiceCatalog.run>[0],
      ),
    ).rejects.toMatchObject({ code: "unavailable" })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
