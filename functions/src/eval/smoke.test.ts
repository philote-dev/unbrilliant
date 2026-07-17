import { describe, expect, it, vi } from "vitest"
import { DEFAULT_GATEWAY_BASE_URL } from "../modelConfig"
import {
  runSmokeCli,
  runSttSmoke,
  runTextSmoke,
  runTtsSmoke,
  type SmokeCliDependencies,
} from "./smoke"

describe("model smoke checks", () => {
  it("accepts a non-empty text response", async () => {
    const completer = { complete: vi.fn().mockResolvedValue("pong") }
    await expect(
      runTextSmoke(completer, "candidate"),
    ).resolves.toMatchObject({ ok: true, bytes: 4 })
    expect(completer.complete).toHaveBeenCalledWith({
      system: "Reply with exactly: pong",
      user: "ping",
      model: "candidate",
    })
  })

  it("rejects an empty text response", async () => {
    const completer = { complete: vi.fn().mockResolvedValue("") }
    await expect(runTextSmoke(completer, "candidate")).resolves.toMatchObject({
      ok: false,
      reason: "empty response",
    })
  })

  it("accepts non-empty transcription", async () => {
    const transcriber = { transcribe: vi.fn().mockResolvedValue("stack") }
    await expect(
      runSttSmoke(
        transcriber,
        "candidate",
        Buffer.from([1, 2]),
        "speech.aiff",
      ),
    ).resolves.toMatchObject({ ok: true, textLength: 5 })
  })

  it("rejects an empty transcription", async () => {
    const transcriber = { transcribe: vi.fn().mockResolvedValue("  ") }
    await expect(
      runSttSmoke(
        transcriber,
        "candidate",
        Buffer.from([1, 2]),
        "speech.aiff",
      ),
    ).resolves.toMatchObject({ ok: false, reason: "empty transcript" })
  })

  it("accepts playable-looking TTS bytes without logging them", async () => {
    const speaker = {
      speak: vi.fn().mockResolvedValue(Buffer.from([0x49, 0x44, 0x33])),
    }
    await expect(
      runTtsSmoke(speaker, "candidate", "alloy"),
    ).resolves.toMatchObject({ ok: true, audioBytes: 3 })
  })

  it("rejects empty TTS bytes", async () => {
    const speaker = {
      speak: vi.fn().mockResolvedValue(Buffer.alloc(0)),
    }
    await expect(
      runTtsSmoke(speaker, "candidate", "alloy"),
    ).resolves.toMatchObject({ ok: false, reason: "empty audio" })
  })
})

function cliDependencies(
  overrides: Partial<SmokeCliDependencies> = {},
): SmokeCliDependencies {
  return {
    env: { AI_API_KEY: "gateway-secret" },
    readAudio: vi.fn().mockResolvedValue(Buffer.from([1, 2, 3])),
    createCompleter: vi.fn().mockReturnValue({
      complete: vi.fn().mockResolvedValue("sensitive response text"),
    }),
    createTranscriber: vi.fn().mockReturnValue({
      transcribe: vi.fn().mockResolvedValue("sensitive transcript"),
    }),
    createSpeaker: vi.fn().mockReturnValue({
      speak: vi.fn().mockResolvedValue(Buffer.from([0x49, 0x44, 0x33])),
    }),
    createRunId: () => "run-123",
    writeOutput: vi.fn(),
    ...overrides,
  }
}

function outputFrom(deps: SmokeCliDependencies): Record<string, unknown> {
  const writeOutput = deps.writeOutput as ReturnType<typeof vi.fn>
  expect(writeOutput).toHaveBeenCalledTimes(1)
  return JSON.parse(writeOutput.mock.calls[0][0]) as Record<string, unknown>
}

describe("smoke CLI", () => {
  it.each(["video", "", "TEXT"])("rejects unsupported capability %j", async (capability) => {
    const deps = cliDependencies()

    await expect(runSmokeCli([capability, "candidate"], deps)).resolves.toBe(1)

    expect(outputFrom(deps)).toEqual({
      status: "failed",
      model: "candidate",
      durationMs: expect.any(Number),
      error: "UsageError",
    })
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })

  it("requires a non-empty model argument", async () => {
    const deps = cliDependencies()

    await expect(runSmokeCli(["text", "  "], deps)).resolves.toBe(1)

    expect(outputFrom(deps)).toMatchObject({
      status: "failed",
      model: "",
      error: "UsageError",
    })
  })

  it("requires only the documented positional arguments", async () => {
    const deps = cliDependencies()

    await expect(
      runSmokeCli(["text", "candidate", "unexpected"], deps),
    ).resolves.toBe(1)

    expect(outputFrom(deps)).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "UsageError",
    })
  })

  it("requires AI_API_KEY without printing environment values", async () => {
    const deps = cliDependencies({
      env: {
        AI_BASE_URL: "https://gateway.example/private-path",
        OTHER_SECRET: "do-not-print",
      },
    })

    await expect(runSmokeCli(["text", "candidate"], deps)).resolves.toBe(1)

    const output = outputFrom(deps)
    expect(output).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "ConfigurationError",
    })
    expect(JSON.stringify(output)).not.toContain("gateway.example")
    expect(JSON.stringify(output)).not.toContain("do-not-print")
  })

  it("defaults text to the gateway with safe metadata and output", async () => {
    const deps = cliDependencies()

    await expect(runSmokeCli(["text", "candidate"], deps)).resolves.toBe(0)

    expect(deps.createCompleter).toHaveBeenCalledWith({
      provider: "truefoundry",
      apiKey: "gateway-secret",
      baseURL: DEFAULT_GATEWAY_BASE_URL,
      metadata: {
        feature: "smoke",
        capability: "text",
        run_id: "run-123",
      },
    })
    const output = outputFrom(deps)
    expect(Object.keys(output).sort()).toEqual(
      ["bytes", "durationMs", "model", "status"].sort(),
    )
    expect(output).toMatchObject({
      status: "ok",
      model: "candidate",
      bytes: Buffer.byteLength("sensitive response text"),
    })
    expect(JSON.stringify(output)).not.toContain("sensitive response text")
    expect(JSON.stringify(output)).not.toContain("gateway-secret")
  })

  it("uses an explicit gateway base URL", async () => {
    const deps = cliDependencies({
      env: {
        AI_API_KEY: "gateway-secret",
        AI_BASE_URL: " https://gateway.example/api/llm ",
      },
    })

    await expect(runSmokeCli(["text", "candidate"], deps)).resolves.toBe(0)

    expect(deps.createCompleter).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: "https://gateway.example/api/llm",
      }),
    )
  })

  it("requires a readable STT audio positional and sends only its basename", async () => {
    const deps = cliDependencies()

    await expect(
      runSmokeCli(["stt", "candidate", "/private/fixtures/speech.aiff"], deps),
    ).resolves.toBe(0)

    expect(deps.readAudio).toHaveBeenCalledWith("/private/fixtures/speech.aiff")
    const transcriber = (
      deps.createTranscriber as ReturnType<typeof vi.fn>
    ).mock.results[0].value
    expect(transcriber.transcribe).toHaveBeenCalledWith({
      audio: Buffer.from([1, 2, 3]),
      filename: "speech.aiff",
      model: "candidate",
    })
    expect(outputFrom(deps)).toMatchObject({
      status: "ok",
      model: "candidate",
      textLength: "sensitive transcript".length,
    })
  })

  it("rejects missing and unreadable STT audio without exposing paths or errors", async () => {
    const missingDeps = cliDependencies()
    await expect(runSmokeCli(["stt", "candidate"], missingDeps)).resolves.toBe(1)
    expect(outputFrom(missingDeps)).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "UsageError",
    })

    const unreadableDeps = cliDependencies({
      readAudio: vi.fn().mockRejectedValue(
        new Error("EACCES /private/secret-fixture.aiff"),
      ),
    })
    await expect(
      runSmokeCli(
        ["stt", "candidate", "/private/secret-fixture.aiff"],
        unreadableDeps,
      ),
    ).resolves.toBe(1)
    const output = outputFrom(unreadableDeps)
    expect(output).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "Error",
    })
    expect(JSON.stringify(output)).not.toContain("secret-fixture")
    expect(unreadableDeps.createTranscriber).not.toHaveBeenCalled()
  })

  it("runs TTS through the gateway and reports counts without audio", async () => {
    const deps = cliDependencies()

    await expect(runSmokeCli(["tts", "candidate"], deps)).resolves.toBe(0)

    expect(deps.createSpeaker).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "truefoundry",
        metadata: {
          feature: "smoke",
          capability: "tts",
          run_id: "run-123",
        },
      }),
    )
    const output = outputFrom(deps)
    expect(Object.keys(output).sort()).toEqual(
      ["audioBytes", "durationMs", "model", "status"].sort(),
    )
    expect(output).toMatchObject({
      status: "ok",
      model: "candidate",
      audioBytes: 3,
    })
    expect(JSON.stringify(output)).not.toContain("SUQz")
  })

  it("redacts provider failures to their error class and exits 1", async () => {
    const deps = cliDependencies({
      createCompleter: vi.fn().mockReturnValue({
        complete: vi.fn().mockRejectedValue(
          new TypeError("raw provider body with gateway-secret"),
        ),
      }),
    })

    await expect(runSmokeCli(["text", "candidate"], deps)).resolves.toBe(1)

    const output = outputFrom(deps)
    expect(output).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "TypeError",
    })
    expect(JSON.stringify(output)).not.toContain("raw provider body")
    expect(JSON.stringify(output)).not.toContain("gateway-secret")
  })
})
