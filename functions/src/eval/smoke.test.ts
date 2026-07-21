import { spawnSync } from "node:child_process"
import { resolve } from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"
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
      speak: vi.fn().mockResolvedValue({
        audio: Buffer.from([0x49, 0x44, 0x33]),
        mime: "audio/mpeg",
      }),
    }
    await expect(
      runTtsSmoke(speaker, "candidate", "alloy"),
    ).resolves.toMatchObject({ ok: true, audioBytes: 3, mime: "audio/mpeg" })
  })

  it("rejects empty TTS bytes", async () => {
    const speaker = {
      speak: vi.fn().mockResolvedValue({
        audio: Buffer.alloc(0),
        mime: "audio/mpeg",
      }),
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
      speak: vi.fn().mockResolvedValue({
        audio: Buffer.from([0x49, 0x44, 0x33]),
        mime: "audio/mpeg",
      }),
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

function environmentWithoutApiKey(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env.AI_API_KEY
  return env
}

function parseOnlyJsonLine(output: string): Record<string, unknown> {
  const lines = output.trim().split(/\r?\n/).filter(Boolean)
  expect(lines).toHaveLength(1)
  return JSON.parse(lines[0]) as Record<string, unknown>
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
      ["audioBytes", "durationMs", "mime", "model", "status"].sort(),
    )
    expect(output).toMatchObject({
      status: "ok",
      model: "candidate",
      audioBytes: 3,
      mime: "audio/mpeg",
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

  it("redacts run ID setup failures and emits one JSON object", async () => {
    const deps = cliDependencies({
      createRunId: () => {
        throw new Error("setup failed at /private/raw-setup-path")
      },
    })

    await expect(runSmokeCli(["text", "candidate"], deps)).resolves.toBe(1)

    const output = outputFrom(deps)
    expect(output).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "Error",
    })
    expect(JSON.stringify(output)).not.toContain("raw-setup-path")
    expect(deps.createCompleter).not.toHaveBeenCalled()
  })
})

describe("compiled smoke entrypoint", () => {
  const functionsRoot = resolve(__dirname, "../..")
  const repoRoot = resolve(functionsRoot, "..")
  const compiledEntrypoint = resolve(functionsRoot, "lib/eval/smoke.js")
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm"

  beforeAll(() => {
    const build = spawnSync(npmCommand, ["run", "build"], {
      cwd: functionsRoot,
      encoding: "utf8",
    })
    expect(build.status, build.stderr || build.stdout).toBe(0)
  })

  it("redacts setup failures at the compiled entrypoint", () => {
    const privatePath = "/private/compiled-setup-path"
    const script = `
      const crypto = require("node:crypto");
      crypto.randomUUID = () => {
        throw new Error("setup failed at ${privatePath}");
      };
      process.env.AI_API_KEY = "test-only-key";
      process.argv = ["node", ${JSON.stringify(compiledEntrypoint)}, "text", "candidate"];
      void require(${JSON.stringify(compiledEntrypoint)}).main();
    `
    const result = spawnSync(process.execPath, ["-e", script], {
      cwd: functionsRoot,
      env: environmentWithoutApiKey(),
      encoding: "utf8",
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toBe("")
    expect(`${result.stdout}${result.stderr}`).not.toContain(privatePath)
    expect(parseOnlyJsonLine(result.stdout)).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "Error",
    })
  })

  it("keeps the silent npm wrapper to one safe JSON line", () => {
    const forwardedPath = "/private/forwarded-stt-path.aiff"
    const result = spawnSync(
      npmCommand,
      [
        "--silent",
        "--prefix",
        functionsRoot,
        "run",
        "smoke:model",
        "--",
        "stt",
        "candidate",
        forwardedPath,
      ],
      {
        cwd: repoRoot,
        env: environmentWithoutApiKey(),
        encoding: "utf8",
      },
    )

    expect(result.status).toBe(1)
    expect(result.stderr).toBe("")
    expect(`${result.stdout}${result.stderr}`).not.toContain(forwardedPath)
    expect(parseOnlyJsonLine(result.stdout)).toMatchObject({
      status: "failed",
      model: "candidate",
      error: "ConfigurationError",
    })
  })
})
