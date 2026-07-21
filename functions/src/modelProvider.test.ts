import { describe, expect, it, vi } from "vitest"
import {
  buildClientOptions,
  modelMeasuredCompleter,
  modelCompleter,
  modelSpeaker,
  modelTranscriber,
} from "./modelProvider"

describe("buildClientOptions", () => {
  it("adds gateway metadata only for TrueFoundry", () => {
    expect(
      buildClientOptions({
        provider: "truefoundry",
        apiKey: "secret",
        baseURL: "https://gateway.example/api/llm",
        metadata: { feature: "hint", user_id: "anonymous" },
      }),
    ).toMatchObject({
      apiKey: "secret",
      baseURL: "https://gateway.example/api/llm",
      maxRetries: 0,
      timeout: 15_000,
      defaultHeaders: {
        "x-tfy-metadata": JSON.stringify({
          feature: "hint",
          user_id: "anonymous",
        }),
        "x-tfy-strict-openai": "true",
      },
    })
  })

  it("does not send gateway headers to a direct provider", () => {
    expect(
      buildClientOptions({
        provider: "openai",
        apiKey: "secret",
        metadata: { feature: "hint" },
      }),
    ).toEqual({
      apiKey: "secret",
      baseURL: undefined,
      maxRetries: 0,
      timeout: 15_000,
    })
  })
})

describe("modelCompleter", () => {
  it("sends system and user messages and returns the content", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: "  hello  " } }],
    })
    const completer = modelCompleter({
      chat: { completions: { create } },
    } as never)

    const output = await completer.complete({
      system: "S",
      user: "U",
      model: "m",
    })

    expect(create).toHaveBeenCalledWith({
      model: "m",
      messages: [
        { role: "system", content: "S" },
        { role: "user", content: "U" },
      ],
    })
    expect(output).toBe("  hello  ")
  })

  it("forwards an explicit classification temperature", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: "{}" } }],
    })
    const completer = modelCompleter({
      chat: { completions: { create } },
    } as never)

    await completer.complete({
      system: "S",
      user: "U",
      model: "m",
      temperature: 0,
    })

    expect(create).toHaveBeenCalledWith({
      model: "m",
      messages: [
        { role: "system", content: "S" },
        { role: "user", content: "U" },
      ],
      temperature: 0,
    })
  })

  it("returns an empty string when the model returns no content", async () => {
    const create = vi.fn().mockResolvedValue({ choices: [] })
    const completer = modelCompleter({
      chat: { completions: { create } },
    } as never)

    await expect(
      completer.complete({ system: "S", user: "U", model: "m" }),
    ).resolves.toBe("")
  })
})

describe("modelMeasuredCompleter", () => {
  it("returns response content and gateway-reported token usage", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: "A useful hint." } }],
      usage: { prompt_tokens: 42, completion_tokens: 9, total_tokens: 51 },
    })
    const completer = modelMeasuredCompleter({
      chat: { completions: { create } },
    } as never)

    await expect(
      completer.complete({ system: "S", user: "U", model: "m" }),
    ).resolves.toEqual({
      content: "A useful hint.",
      usage: { inputTokens: 42, outputTokens: 9, totalTokens: 51 },
    })
  })

  it("returns null token counts when the gateway omits usage", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: null } }],
    })
    const completer = modelMeasuredCompleter({
      chat: { completions: { create } },
    } as never)

    await expect(
      completer.complete({ system: "S", user: "U", model: "m" }),
    ).resolves.toEqual({
      content: "",
      usage: { inputTokens: null, outputTokens: null, totalTokens: null },
    })
  })
})

describe("modelSpeaker", () => {
  it("calls audio speech creation and returns provider-reported MIME metadata", async () => {
    const create = vi.fn().mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      headers: new Headers({ "content-type": "audio/wav" }),
    })
    const speaker = modelSpeaker({
      audio: { speech: { create } },
    } as never)

    const output = await speaker.speak({
      text: "hi",
      model: "gpt-4o-mini-tts",
      voice: "alloy",
      instructions: "Speak warmly.",
    })

    expect(create).toHaveBeenCalledWith({
      model: "gpt-4o-mini-tts",
      voice: "alloy",
      input: "hi",
      response_format: "mp3",
      instructions: "Speak warmly.",
    })
    expect(output).toEqual({
      audio: Buffer.from([1, 2, 3]),
      mime: "audio/wav",
    })
  })

  it("omits instructions when none are provided", async () => {
    const create = vi.fn().mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      headers: new Headers({ "content-type": "audio/mpeg" }),
    })
    const speaker = modelSpeaker({
      audio: { speech: { create } },
    } as never)

    await speaker.speak({
      text: "hi",
      model: "gpt-4o-mini-tts",
      voice: "alloy",
    })

    const argument = create.mock.calls[0][0]
    expect(argument).not.toHaveProperty("instructions")
    expect(argument.model).toBe("gpt-4o-mini-tts")
    expect(argument.voice).toBe("alloy")
    expect(argument.input).toBe("hi")
    expect(argument.response_format).toBe("mp3")
  })
})

describe("modelTranscriber", () => {
  it("sends a file built from the buffer and returns transcript text", async () => {
    const create = vi.fn().mockResolvedValue({ text: " hello world " })
    const transcriber = modelTranscriber({
      audio: { transcriptions: { create } },
    } as never)

    const output = await transcriber.transcribe({
      audio: Buffer.from([4, 5, 6]),
      filename: "speech.webm",
      model: "gpt-4o-mini-transcribe",
    })

    expect(create).toHaveBeenCalledTimes(1)
    const argument = create.mock.calls[0][0]
    expect(argument.model).toBe("gpt-4o-mini-transcribe")
    expect(argument.file).toBeDefined()
    expect(argument.file.name).toBe("speech.webm")
    expect(output).toBe(" hello world ")
  })

  it("returns an empty string when the model returns no text", async () => {
    const create = vi.fn().mockResolvedValue({ text: undefined })
    const transcriber = modelTranscriber({
      audio: { transcriptions: { create } },
    } as never)

    await expect(
      transcriber.transcribe({
        audio: Buffer.from([7, 8, 9]),
        filename: "speech.webm",
        model: "gpt-4o-mini-transcribe",
      }),
    ).resolves.toBe("")
  })
})
