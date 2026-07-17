# Model Provider Gateway Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Poly text generation and batch transcription to the existing TrueFoundry gateway, preserve provider-neutral feature boundaries, compare low-cost model candidates, and keep TTS and Realtime as explicit direct exceptions until their gateway compatibility gates pass.

**Architecture:** Keep the existing `Completer`, `Speaker`, `Transcriber`, and `RealtimeTokenMinter` capability contracts. Replace provider-named construction and configuration with two focused neutral modules, then route each callable through role-based configuration. Use the existing OpenAI SDK as the current wire client because TrueFoundry exposes documented OpenAI-shaped endpoints; contain direct OpenAI Realtime in its own implementation file.

**Tech Stack:** TypeScript 6, Node 20, Firebase Functions v2, Firebase Secret Parameters, OpenAI Node SDK 6.45, Vitest 4, React 19, TrueFoundry AI Gateway

## Global Constraints

- Do not introduce a provider class hierarchy, plugin registry, or virtual-model control plane.
- Public feature, callable, contract, and top-level system names must remain provider-neutral.
- The first text baseline is `openai-group/gpt-5.4-nano`.
- Batch STT starts with `openai-group/whisper-1`.
- Feature-specific text overrides are optional and must be justified by evaluation results.
- Prefer the lowest-cost candidate that clears safety, quality, and latency thresholds.
- The project may consume only existing TrueFoundry model IDs.
- Preserve the seven browser callable names and their fail-soft product behavior.
- Keep OpenAI Realtime direct until every Realtime exit criterion in the design spec passes.
- Keep TTS direct until a gateway candidate passes endpoint, output, voice, instruction, and playback checks.
- Never commit or print a private provider credential, authorization header, or ephemeral token.
- Root `.env` contains public Firebase browser configuration only after migration.
- Paid live tests are opt-in and never run in ordinary CI.
- No em dashes in code, comments, documentation, commit messages, or UI copy.
- Update current documentation at every verified migration gate.
- Follow `docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md`.

## Scope boundary

This plan delivers a working first migration:

- TrueFoundry for health, hints, scoring, probes, and batch STT
- a neutral provider seam that can be pointed back at a direct compatible API
- explicit direct-provider TTS and Realtime exceptions
- a repeatable text-model evaluation harness
- TTS gateway smoke testing and a documented cutover decision
- credential cleanup, operator documentation, and canary verification

A gateway Realtime redesign is a separate implementation plan after the current
gateway is proven to satisfy browser authorization and streaming requirements.

## File map

### Create

- `functions/src/modelConfig.ts`: secrets, provider settings, role-based model resolution
- `functions/src/modelConfig.test.ts`: provider, base URL, secret-name, and model fallback tests
- `functions/src/modelProvider.ts`: neutral capability contracts and SDK-backed implementations
- `functions/src/modelProvider.test.ts`: request shape, metadata-header, audio, and timeout tests
- `functions/src/openaiRealtime.ts`: isolated direct OpenAI Realtime token implementation
- `functions/src/openaiRealtime.test.ts`: direct Realtime URL, body, and redacted-error tests
- `functions/src/eval/types.ts`: evaluation fixture, result, and report types
- `functions/src/eval/fixtures.ts`: reviewed hint, score, and probe fixtures
- `functions/src/eval/validators.ts`: feature-specific pass/fail calculations
- `functions/src/eval/validators.test.ts`: deterministic validator tests
- `functions/src/eval/run.ts`: opt-in candidate runner with request and budget gates
- `functions/src/eval/report.ts`: secret-free Markdown and JSON report generation
- `functions/src/eval/report.test.ts`: redaction and report-shape tests
- `functions/.env.example`: non-secret provider and model configuration
- `docs/plans/2026-07-16-model-provider-evaluation.md`: generated, reviewed evaluation report

### Modify

- `functions/src/healthCheck.ts`: neutral provider construction, role model, provider diagnostics
- `functions/src/healthCheck.test.ts`: provider diagnostic and neutral contract imports
- `functions/src/poly/hint.ts`: gateway provider construction and hint model role
- `functions/src/poly/hint.test.ts`: neutral contract import
- `functions/src/poly/score.ts`: gateway provider construction and score model role
- `functions/src/poly/score.test.ts`: neutral contract import
- `functions/src/poly/probe.ts`: gateway provider construction and probe model role
- `functions/src/poly/probe.test.ts`: neutral contract import
- `functions/src/poly/transcribe.ts`: gateway provider construction and STT model
- `functions/src/poly/transcribe.test.ts`: neutral contract import
- `functions/src/poly/speak.ts`: neutral speaker construction with temporary direct TTS configuration
- `functions/src/poly/speak.test.ts`: neutral contract import
- `functions/src/poly/realtimeToken.ts`: dedicated direct Realtime secret and implementation
- `functions/src/poly/realtimeToken.test.ts`: neutral contract import
- `functions/package.json`: smoke and evaluation commands
- `functions/tsconfig.json`: keep evaluation source compiled under `src`
- `.gitignore`: ignore local raw evaluation output
- `package.json`: source the canonical local gateway config for the AI emulator
- `src/lib/ai/polyClient.ts`: expose provider in health diagnostics
- `src/lib/ai/polyClient.test.ts`: assert provider diagnostic pass-through
- `src/screens/PolyLab.tsx`: provider-neutral setup guidance and provider/model display
- `docs/architecture.md`: current gateway and direct-exception architecture
- `docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md`: verified decisions and status
- historical setup docs that still instruct users to create a general `OPENAI_API_KEY`

### Delete after all imports move

- `functions/src/openai.ts`
- `functions/src/openai.test.ts`
- `functions/src/openaiConfig.ts`
- `functions/src/openaiConfig.test.ts`

---

### Task 1: Provider-neutral configuration and secret separation

**Files:**
- Create: `functions/src/modelConfig.ts`
- Create: `functions/src/modelConfig.test.ts`
- Create: `functions/.env.example`
- Modify: `.gitignore`

**Interfaces:**
- Produces: `ProviderId`, `TextModelRole`, `ProviderSettings`
- Produces: `AI_API_KEY`, `OPENAI_TTS_API_KEY`, `OPENAI_REALTIME_API_KEY`
- Produces: `resolveProviderSettings(apiKey, metadata)`, `resolveTextModel(role)`, `resolveTtsModel()`, `resolveSttModel()`, `resolveTtsVoice()`, `resolveRealtimeModel()`
- Consumes: Firebase `defineSecret` and `process.env`

- [ ] **Step 1: Write failing configuration tests**

Create `functions/src/modelConfig.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  AI_API_KEY,
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_STT_MODEL,
  DEFAULT_TEXT_MODEL,
  OPENAI_REALTIME_API_KEY,
  OPENAI_TTS_API_KEY,
  resolveProviderSettings,
  resolveRealtimeModel,
  resolveSttModel,
  resolveTextModel,
  resolveTtsModel,
  resolveTtsVoice,
} from "./modelConfig"

const ENV_KEYS = [
  "AI_PROVIDER",
  "AI_BASE_URL",
  "AI_TEXT_MODEL",
  "AI_HINT_MODEL",
  "AI_SCORE_MODEL",
  "AI_PROBE_MODEL",
  "AI_TTS_MODEL",
  "AI_STT_MODEL",
  "AI_TTS_VOICE",
  "OPENAI_REALTIME_MODEL",
] as const

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key]
}

beforeEach(clearEnv)
afterEach(clearEnv)

describe("modelConfig", () => {
  it("uses provider-neutral secret names", () => {
    expect(AI_API_KEY.name).toBe("AI_API_KEY")
    expect(OPENAI_TTS_API_KEY.name).toBe("OPENAI_TTS_API_KEY")
    expect(OPENAI_REALTIME_API_KEY.name).toBe("OPENAI_REALTIME_API_KEY")
  })

  it("defaults the first migration to TrueFoundry", () => {
    expect(resolveProviderSettings("secret", { feature: "hint" })).toEqual({
      provider: "truefoundry",
      apiKey: "secret",
      baseURL: DEFAULT_GATEWAY_BASE_URL,
      metadata: { feature: "hint" },
    })
  })

  it("allows a direct compatible provider without a base URL", () => {
    process.env.AI_PROVIDER = "openai"
    expect(resolveProviderSettings("secret", { feature: "score" })).toEqual({
      provider: "openai",
      apiKey: "secret",
      baseURL: undefined,
      metadata: { feature: "score" },
    })
  })

  it("rejects an unsupported provider ID", () => {
    process.env.AI_PROVIDER = "unknown"
    expect(() => resolveProviderSettings("secret", {})).toThrow("Unsupported AI_PROVIDER")
  })

  it("uses one baseline text model with optional role overrides", () => {
    expect(resolveTextModel("health")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("hint")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("score")).toBe(DEFAULT_TEXT_MODEL)
    expect(resolveTextModel("probe")).toBe(DEFAULT_TEXT_MODEL)

    process.env.AI_TEXT_MODEL = "baseline"
    process.env.AI_SCORE_MODEL = "stronger-score-model"
    expect(resolveTextModel("hint")).toBe("baseline")
    expect(resolveTextModel("score")).toBe("stronger-score-model")
  })

  it("resolves audio and Realtime defaults and overrides", () => {
    expect(resolveSttModel()).toBe(DEFAULT_STT_MODEL)
    expect(resolveTtsModel()).toBe("gpt-4o-mini-tts")
    expect(resolveTtsVoice()).toBe("alloy")
    expect(resolveRealtimeModel()).toBe("gpt-4o-transcribe")

    process.env.AI_STT_MODEL = "stt-override"
    process.env.AI_TTS_MODEL = "tts-override"
    process.env.AI_TTS_VOICE = "coral"
    process.env.OPENAI_REALTIME_MODEL = "realtime-override"
    expect(resolveSttModel()).toBe("stt-override")
    expect(resolveTtsModel()).toBe("tts-override")
    expect(resolveTtsVoice()).toBe("coral")
    expect(resolveRealtimeModel()).toBe("realtime-override")
  })
})
```

- [ ] **Step 2: Run the tests and verify the missing module failure**

Run:

```bash
npm --prefix functions test -- src/modelConfig.test.ts
```

Expected: FAIL because `./modelConfig` does not exist.

- [ ] **Step 3: Implement the neutral configuration module**

Create `functions/src/modelConfig.ts`:

```ts
import { defineSecret } from "firebase-functions/params"

export type ProviderId = "truefoundry" | "openai"
export type TextModelRole = "health" | "hint" | "score" | "probe"

export interface ProviderSettings {
  provider: ProviderId
  apiKey: string
  baseURL?: string
  metadata: Record<string, string>
}

export const AI_API_KEY = defineSecret("AI_API_KEY")
export const OPENAI_TTS_API_KEY = defineSecret("OPENAI_TTS_API_KEY")
export const OPENAI_REALTIME_API_KEY = defineSecret("OPENAI_REALTIME_API_KEY")

export const DEFAULT_GATEWAY_BASE_URL =
  "https://tfy.promptlens.trilogy.com/api/llm"
export const DEFAULT_TEXT_MODEL = "openai-group/gpt-5.4-nano"
export const DEFAULT_STT_MODEL = "openai-group/whisper-1"
export const DEFAULT_TTS_MODEL = "gpt-4o-mini-tts"
export const DEFAULT_TTS_VOICE = "alloy"
export const DEFAULT_REALTIME_MODEL = "gpt-4o-transcribe"

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

function resolveProvider(): ProviderId {
  const value = optionalEnv("AI_PROVIDER") ?? "truefoundry"
  if (value !== "truefoundry" && value !== "openai") {
    throw new Error(`Unsupported AI_PROVIDER: ${value}`)
  }
  return value
}

export function resolveProviderSettings(
  apiKey: string,
  metadata: Record<string, string>,
): ProviderSettings {
  const provider = resolveProvider()
  return {
    provider,
    apiKey,
    baseURL:
      optionalEnv("AI_BASE_URL") ??
      (provider === "truefoundry" ? DEFAULT_GATEWAY_BASE_URL : undefined),
    metadata,
  }
}

export function resolveTextModel(role: TextModelRole): string {
  const baseline = optionalEnv("AI_TEXT_MODEL") ?? DEFAULT_TEXT_MODEL
  const overrideName: Partial<Record<TextModelRole, string>> = {
    hint: "AI_HINT_MODEL",
    score: "AI_SCORE_MODEL",
    probe: "AI_PROBE_MODEL",
  }
  const name = overrideName[role]
  return (name && optionalEnv(name)) || baseline
}

export function resolveSttModel(): string {
  return optionalEnv("AI_STT_MODEL") ?? DEFAULT_STT_MODEL
}

export function resolveTtsModel(): string {
  return optionalEnv("AI_TTS_MODEL") ?? DEFAULT_TTS_MODEL
}

export function resolveTtsVoice(): string {
  return optionalEnv("AI_TTS_VOICE") ?? DEFAULT_TTS_VOICE
}

export function resolveRealtimeModel(): string {
  return optionalEnv("OPENAI_REALTIME_MODEL") ?? DEFAULT_REALTIME_MODEL
}
```

- [ ] **Step 4: Add tracked non-secret Functions configuration**

Create `functions/.env.example`:

```dotenv
# Non-secret model-provider configuration.
# Secrets belong in Firebase Secret Manager or the ignored .secret.local file.
AI_PROVIDER=truefoundry
AI_BASE_URL=https://tfy.promptlens.trilogy.com/api/llm
AI_TEXT_MODEL=openai-group/gpt-5.4-nano
AI_STT_MODEL=openai-group/whisper-1
AI_TTS_MODEL=gpt-4o-mini-tts
AI_TTS_VOICE=alloy
OPENAI_REALTIME_MODEL=gpt-4o-transcribe

# Add only after evaluation proves a role-specific model is better.
# AI_HINT_MODEL=
# AI_SCORE_MODEL=
# AI_PROBE_MODEL=
```

Update `.gitignore` so raw local evaluation output cannot be committed:

```gitignore
# Paid model evaluation output is local; only the reviewed Markdown report is tracked
functions/.eval-results/
```

- [ ] **Step 5: Run the focused tests**

Run:

```bash
npm --prefix functions test -- src/modelConfig.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add .gitignore functions/.env.example functions/src/modelConfig.ts functions/src/modelConfig.test.ts
git commit -m "refactor(ai): add provider-neutral model configuration"
```

---

### Task 2: Neutral model capabilities and isolated Realtime implementation

**Files:**
- Create: `functions/src/modelProvider.ts`
- Create: `functions/src/modelProvider.test.ts`
- Create: `functions/src/openaiRealtime.ts`
- Create: `functions/src/openaiRealtime.test.ts`

**Interfaces:**
- Consumes: `ProviderSettings` from Task 1
- Produces: `Completer`, `Speaker`, `Transcriber`, `RealtimeTokenMinter`
- Produces: `createCompleter(settings)`, `createSpeaker(settings)`, `createTranscriber(settings)`
- Produces: `createOpenAIRealtimeTokenMinter(apiKey, fetchImpl?)`

- [ ] **Step 1: Write failing neutral provider tests**

Create `functions/src/modelProvider.test.ts` by moving the completion, speech, and
transcription cases from `openai.test.ts`, then rename all public helpers:

```ts
import { describe, expect, it, vi } from "vitest"
import {
  buildClientOptions,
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

describe("neutral capability adapters", () => {
  it("sends a chat completion and returns content", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: "hello" } }],
    })
    const completer = modelCompleter({
      chat: { completions: { create } },
    } as never)
    await expect(
      completer.complete({ system: "S", user: "U", model: "m" }),
    ).resolves.toBe("hello")
    expect(create).toHaveBeenCalledWith({
      model: "m",
      messages: [
        { role: "system", content: "S" },
        { role: "user", content: "U" },
      ],
    })
  })

  it("returns mp3 bytes from speech", async () => {
    const create = vi.fn().mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    })
    const speaker = modelSpeaker({ audio: { speech: { create } } } as never)
    const output = await speaker.speak({
      text: "hello",
      model: "tts-model",
      voice: "alloy",
      instructions: "Speak warmly.",
    })
    expect([...output]).toEqual([1, 2, 3])
  })

  it("uploads audio and returns transcript text", async () => {
    const create = vi.fn().mockResolvedValue({ text: "spoken" })
    const transcriber = modelTranscriber({
      audio: { transcriptions: { create } },
    } as never)
    await expect(
      transcriber.transcribe({
        audio: Buffer.from([1, 2]),
        filename: "speech.webm",
        model: "stt-model",
      }),
    ).resolves.toBe("spoken")
  })
})
```

- [ ] **Step 2: Run the provider tests and verify the missing module failure**

Run:

```bash
npm --prefix functions test -- src/modelProvider.test.ts
```

Expected: FAIL because `./modelProvider` does not exist.

- [ ] **Step 3: Implement the neutral provider module**

Create `functions/src/modelProvider.ts`. Move the existing capability interfaces
and OpenAI-shaped SDK calls from `openai.ts`, but expose neutral names:

```ts
import OpenAI, { toFile } from "openai"
import type { ProviderSettings } from "./modelConfig"

export interface CompletionRequest {
  system: string
  user: string
  model: string
}

export interface Completer {
  complete(req: CompletionRequest): Promise<string>
}

export interface SpeechRequest {
  text: string
  model: string
  voice: string
  instructions?: string
}

export interface Speaker {
  speak(req: SpeechRequest): Promise<Buffer>
}

export interface TranscriptionRequest {
  audio: Buffer
  filename: string
  model: string
}

export interface Transcriber {
  transcribe(req: TranscriptionRequest): Promise<string>
}

export interface RealtimeTokenResult {
  value: string
  expiresAt: number
}

export interface RealtimeTokenMinter {
  mint(model: string): Promise<RealtimeTokenResult>
}

type ClientOptions = ConstructorParameters<typeof OpenAI>[0]

export function buildClientOptions(settings: ProviderSettings): ClientOptions {
  const common = {
    apiKey: settings.apiKey,
    baseURL: settings.baseURL,
    maxRetries: 0,
    timeout: 15_000,
  }
  if (settings.provider !== "truefoundry") return common
  return {
    ...common,
    defaultHeaders: {
      "x-tfy-metadata": JSON.stringify(settings.metadata),
      "x-tfy-strict-openai": "true",
    },
  }
}

function createSdkClient(settings: ProviderSettings): OpenAI {
  return new OpenAI(buildClientOptions(settings))
}

export function modelCompleter(client: OpenAI): Completer {
  return {
    async complete({ system, user, model }) {
      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      })
      return response.choices[0]?.message?.content ?? ""
    },
  }
}

export function createCompleter(settings: ProviderSettings): Completer {
  return modelCompleter(createSdkClient(settings))
}

export function modelSpeaker(client: OpenAI): Speaker {
  return {
    async speak({ text, model, voice, instructions }) {
      const response = await client.audio.speech.create({
        model,
        voice,
        input: text,
        response_format: "mp3",
        ...(instructions ? { instructions } : {}),
      })
      return Buffer.from(await response.arrayBuffer())
    },
  }
}

export function createSpeaker(settings: ProviderSettings): Speaker {
  return modelSpeaker(createSdkClient(settings))
}

export function modelTranscriber(client: OpenAI): Transcriber {
  return {
    async transcribe({ audio, filename, model }) {
      const file = await toFile(audio, filename)
      const response = await client.audio.transcriptions.create({ file, model })
      return response.text ?? ""
    },
  }
}

export function createTranscriber(settings: ProviderSettings): Transcriber {
  return modelTranscriber(createSdkClient(settings))
}
```

Do not add generic provider registration or expose the SDK client to feature code.

- [ ] **Step 4: Write failing isolated Realtime tests**

Create `functions/src/openaiRealtime.test.ts` from the Realtime cases in
`openai.test.ts`. Import `createOpenAIRealtimeTokenMinter` from
`./openaiRealtime`. Keep the existing assertions for:

```ts
expect(String(url)).toBe(
  "https://api.openai.com/v1/realtime/client_secrets",
)
expect(init.headers.Authorization).toBe("Bearer direct-secret")
expect(body.session.type).toBe("transcription")
expect(body.session.audio.input.transcription.model).toBe(
  "gpt-4o-transcribe",
)
expect(body.session.audio.input.turn_detection.type).toBe("server_vad")
```

Add an error assertion that checks only the status, never the response body or
authorization value:

```ts
await expect(minter.mint("gpt-4o-transcribe")).rejects.toThrow(
  "realtime token mint failed: 401",
)
```

- [ ] **Step 5: Implement the isolated Realtime module**

Create `functions/src/openaiRealtime.ts` by moving only the existing
`openAIRealtimeTokenMinter` implementation from `openai.ts`. Rename it and import
the neutral contract:

```ts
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
```

- [ ] **Step 6: Run focused provider tests**

Run:

```bash
npm --prefix functions test -- src/modelProvider.test.ts src/openaiRealtime.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add functions/src/modelProvider.ts functions/src/modelProvider.test.ts functions/src/openaiRealtime.ts functions/src/openaiRealtime.test.ts
git commit -m "refactor(ai): isolate neutral capabilities from direct realtime"
```

---

### Task 3: Migrate text callables to gateway roles and metadata

**Files:**
- Modify: `functions/src/healthCheck.ts`
- Modify: `functions/src/healthCheck.test.ts`
- Modify: `functions/src/poly/hint.ts`
- Modify: `functions/src/poly/hint.test.ts`
- Modify: `functions/src/poly/score.ts`
- Modify: `functions/src/poly/score.test.ts`
- Modify: `functions/src/poly/probe.ts`
- Modify: `functions/src/poly/probe.test.ts`
- Modify: `src/lib/ai/polyClient.ts`
- Modify: `src/lib/ai/polyClient.test.ts`
- Modify: `src/screens/PolyLab.tsx`

**Interfaces:**
- Consumes: `AI_API_KEY`, `resolveProviderSettings`, `resolveTextModel`
- Consumes: `createCompleter`
- Produces: `HealthResult.provider`
- Preserves: `generateHint`, `scoreExplanation`, and `probeQuestion` core signatures

- [ ] **Step 1: Update neutral type imports in core tests**

In `healthCheck.test.ts`, `poly/hint.test.ts`, `poly/score.test.ts`, and
`poly/probe.test.ts`, replace imports from `openai` with imports from
`modelProvider`. Do not change the fake capability objects or behavior assertions.

- [ ] **Step 2: Add a failing provider diagnostic test**

Change the health core signature and assertion in `healthCheck.test.ts`:

```ts
const result = await runHealthCheck(
  completerReturning("  pong\n"),
  "truefoundry",
  "openai-group/gpt-5.4-nano",
  "user-1",
)
expect(result).toEqual({
  ok: true,
  provider: "truefoundry",
  model: "openai-group/gpt-5.4-nano",
  reply: "pong",
  uid: "user-1",
})
```

Update the null-user and error tests to pass `"truefoundry"` before the model.

- [ ] **Step 3: Run text tests and verify the health signature failure**

Run:

```bash
npm --prefix functions test -- src/healthCheck.test.ts src/poly/hint.test.ts src/poly/score.test.ts src/poly/probe.test.ts
```

Expected: FAIL in `healthCheck.test.ts` because `runHealthCheck` does not yet
accept or return `provider`.

- [ ] **Step 4: Migrate the health callable**

Update `functions/src/healthCheck.ts`:

```ts
import { logger } from "firebase-functions"
import { HttpsError, onCall } from "firebase-functions/https"
import { createCompleter, type Completer } from "./modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveTextModel,
} from "./modelConfig"

const HEALTH_SYSTEM =
  "You are a health check. Reply with exactly the single word: pong"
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
```

The error log intentionally excludes prompts, learner text, headers, keys, and
raw provider error bodies.

- [ ] **Step 5: Migrate hint, score, and probe wrappers**

For each callable, keep the pure core unchanged and replace only provider
construction, model resolution, secret binding, and safe log metadata.

Use these exact role and feature pairs:

```ts
// functions/src/poly/hint.ts
const settings = resolveProviderSettings(AI_API_KEY.value(), {
  feature: "hint",
  user_id: request.auth?.uid ?? "anonymous",
})
return await generateHint(
  createCompleter(settings),
  resolveTextModel("hint"),
  request.data as HintArgs,
)

// functions/src/poly/score.ts
const settings = resolveProviderSettings(AI_API_KEY.value(), {
  feature: "score",
  user_id: request.auth?.uid ?? "anonymous",
})
return await scoreExplanation(
  createCompleter(settings),
  resolveTextModel("score"),
  request.data as ScoreArgs,
)

// functions/src/poly/probe.ts
const settings = resolveProviderSettings(AI_API_KEY.value(), {
  feature: "probe",
  user_id: request.auth?.uid ?? "anonymous",
})
return await probeQuestion(
  createCompleter(settings),
  resolveTextModel("probe"),
  request.data as ProbeArgs,
)
```

Each wrapper must bind `{ secrets: [AI_API_KEY] }`. Each catch block must retain
the current fail-soft result and log only `feature`, `provider`, `model`, and the
error class.

- [ ] **Step 6: Update the browser health type and test**

Add `provider: string` to `HealthResult` in `src/lib/ai/polyClient.ts`.

In `polyClient.test.ts`, use:

```ts
data: {
  ok: true,
  provider: "truefoundry",
  model: "openai-group/gpt-5.4-nano",
  reply: "pong",
  uid: null,
}
```

Assert the returned value includes the same provider and model.

Update `mockHealth()` in `src/screens/PolyLab.tsx` at the same time so the app
continues to typecheck:

```ts
return {
  ok: true,
  provider: "mock",
  model: "fast-text-model (mock)",
  reply: "pong",
  uid: null,
}
```

Render `result.provider` immediately before `result.model` in the health result.
The browser displays diagnostics but makes no routing decision.

- [ ] **Step 7: Run focused Functions and browser tests**

Run:

```bash
npm --prefix functions test -- src/healthCheck.test.ts src/poly/hint.test.ts src/poly/score.test.ts src/poly/probe.test.ts
npm test -- src/lib/ai/polyClient.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add functions/src/healthCheck.ts functions/src/healthCheck.test.ts functions/src/poly/hint.ts functions/src/poly/hint.test.ts functions/src/poly/score.ts functions/src/poly/score.test.ts functions/src/poly/probe.ts functions/src/poly/probe.test.ts src/lib/ai/polyClient.ts src/lib/ai/polyClient.test.ts src/screens/PolyLab.tsx
git commit -m "feat(ai): route Poly text roles through model provider config"
```

---

### Task 4: Migrate batch STT and isolate direct audio exceptions

**Files:**
- Modify: `functions/src/poly/transcribe.ts`
- Modify: `functions/src/poly/transcribe.test.ts`
- Modify: `functions/src/poly/speak.ts`
- Modify: `functions/src/poly/speak.test.ts`
- Modify: `functions/src/poly/realtimeToken.ts`
- Modify: `functions/src/poly/realtimeToken.test.ts`
- Delete: `functions/src/openai.ts`
- Delete: `functions/src/openai.test.ts`
- Delete: `functions/src/openaiConfig.ts`
- Delete: `functions/src/openaiConfig.test.ts`

**Interfaces:**
- Consumes: neutral provider contracts and Task 1 secrets
- Gateway path: `polyTranscribe` with `AI_API_KEY`
- Temporary direct paths: `polySpeak` with `OPENAI_TTS_API_KEY`,
  `polyRealtimeToken` with `OPENAI_REALTIME_API_KEY`
- Preserves: all callable response shapes

- [ ] **Step 1: Update audio test imports**

Replace type imports from `../openai` with `../modelProvider` in:

- `poly/transcribe.test.ts`
- `poly/speak.test.ts`
- `poly/realtimeToken.test.ts`

Run the three tests. Expected: PASS because the capability interfaces are
structurally unchanged.

- [ ] **Step 2: Migrate batch transcription to TrueFoundry**

In `poly/transcribe.ts`, use:

```ts
import { createTranscriber, type Transcriber } from "../modelProvider"
import {
  AI_API_KEY,
  resolveProviderSettings,
  resolveSttModel,
} from "../modelConfig"
```

Replace the callable wrapper with:

```ts
export const polyTranscribe = onCall(
  { secrets: [AI_API_KEY] },
  async (request): Promise<TranscribeResult> => {
    const model = resolveSttModel()
    const settings = resolveProviderSettings(AI_API_KEY.value(), {
      feature: "batch_stt",
      user_id: request.auth?.uid ?? "anonymous",
    })
    try {
      return await transcribeAudio(
        createTranscriber(settings),
        model,
        request.data as TranscribeArgs,
      )
    } catch (error) {
      logger.error("polyTranscribe failed", {
        provider: settings.provider,
        model,
        error: error instanceof Error ? error.name : "unknown",
      })
      return { text: null }
    }
  },
)
```

- [ ] **Step 3: Keep TTS direct behind the neutral `Speaker` seam**

In `poly/speak.ts`, import `createSpeaker` and `Speaker` from `modelProvider`.
Bind only `OPENAI_TTS_API_KEY` for this temporary direct path. Construct settings
without gateway headers:

```ts
const settings = {
  provider: "openai" as const,
  apiKey: OPENAI_TTS_API_KEY.value(),
  baseURL: undefined,
  metadata: {
    feature: "tts",
    user_id: request.auth?.uid ?? "anonymous",
  },
}
```

Keep `synthesizeSpeech`, `POLY_INSTRUCTIONS`, mp3 output, text caps, and fail-soft
behavior unchanged. Add a comment that removal is gated by the TTS compatibility
task, not by text gateway success.

- [ ] **Step 4: Move Realtime to its dedicated direct secret**

In `poly/realtimeToken.ts`:

```ts
import type { RealtimeTokenMinter } from "../modelProvider"
import { createOpenAIRealtimeTokenMinter } from "../openaiRealtime"
import {
  OPENAI_REALTIME_API_KEY,
  resolveRealtimeModel,
} from "../modelConfig"
```

Bind `{ secrets: [OPENAI_REALTIME_API_KEY] }` and call:

```ts
const minter = createOpenAIRealtimeTokenMinter(
  OPENAI_REALTIME_API_KEY.value(),
)
```

Keep the callable response and fail-soft return unchanged.

- [ ] **Step 5: Verify no production or test imports use old provider files**

Run:

```bash
rg 'openaiConfig|from "[.][.]?/openai"|from "[.]/openai"' functions/src
```

Expected: no matches. Imports of the npm package in `modelProvider.ts` and the
explicit `openaiRealtime` module are expected and use different search strings.

- [ ] **Step 6: Delete superseded files**

Delete:

```text
functions/src/openai.ts
functions/src/openai.test.ts
functions/src/openaiConfig.ts
functions/src/openaiConfig.test.ts
```

- [ ] **Step 7: Run all Functions tests and build**

Run:

```bash
npm --prefix functions test
npm --prefix functions run build
```

Expected: all tests PASS and TypeScript exits 0.

- [ ] **Step 8: Commit**

```bash
git add functions/src
git commit -m "feat(ai): migrate STT and split direct audio credentials"
```

---

### Task 5: Local gateway startup and capability smoke runner

**Files:**
- Create: `functions/src/eval/smoke.ts`
- Create: `functions/src/eval/smoke.test.ts`
- Modify: `functions/package.json`
- Modify: `package.json`
- Modify: `src/screens/PolyLab.tsx`

**Interfaces:**
- Produces: `runTextSmoke`, `runSttSmoke`, `runTtsSmoke`
- Produces CLI: `npm --silent --prefix functions run smoke:model -- <capability> <model> [audio-file]`
- Consumes local `AI_API_KEY`, `AI_BASE_URL`, and fixture paths

- [ ] **Step 1: Write failing smoke-runner tests**

Create `functions/src/eval/smoke.test.ts` with injected capabilities:

```ts
import { describe, expect, it, vi } from "vitest"
import { runSttSmoke, runTextSmoke, runTtsSmoke } from "./smoke"

describe("model smoke checks", () => {
  it("accepts a non-empty text response", async () => {
    const completer = { complete: vi.fn().mockResolvedValue("pong") }
    await expect(
      runTextSmoke(completer, "candidate"),
    ).resolves.toMatchObject({ ok: true, bytes: 4 })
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

  it("accepts playable-looking TTS bytes without logging them", async () => {
    const speaker = {
      speak: vi.fn().mockResolvedValue(Buffer.from([0x49, 0x44, 0x33])),
    }
    await expect(
      runTtsSmoke(speaker, "candidate", "alloy"),
    ).resolves.toMatchObject({ ok: true, audioBytes: 3 })
  })
})
```

- [ ] **Step 2: Run the smoke tests and verify the missing module failure**

Run:

```bash
npm --prefix functions test -- src/eval/smoke.test.ts
```

Expected: FAIL because `./smoke` does not exist.

- [ ] **Step 3: Implement capability smoke functions and CLI**

Create `functions/src/eval/smoke.ts` with pure injected functions plus a CLI entry.
The CLI must:

- accept exactly `text`, `stt`, or `tts`
- require a model argument
- require a readable third positional audio-file argument for `stt`
- require `AI_API_KEY`
- default `AI_BASE_URL` to the configured gateway URL
- use metadata `{ feature: "smoke", capability, run_id }`
- print only JSON fields for status, model, duration, byte or character counts,
  and redacted error class
- exit 1 on failure
- never print response text, audio bytes, headers, or keys

Define the result type before the smoke functions:

```ts
export type SmokeResult =
  | {
      ok: true
      durationMs: number
      bytes?: number
      textLength?: number
      audioBytes?: number
    }
  | {
      ok: false
      durationMs: number
      reason: string
    }
```

Use these pure implementations:

```ts
export async function runTextSmoke(
  completer: Completer,
  model: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const text = await completer.complete({
    system: "Reply with exactly: pong",
    user: "ping",
    model,
  })
  return text.trim()
    ? {
        ok: true,
        durationMs: performance.now() - started,
        bytes: Buffer.byteLength(text),
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty response",
      }
}

export async function runSttSmoke(
  transcriber: Transcriber,
  model: string,
  audio: Buffer,
  filename: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const text = await transcriber.transcribe({ audio, filename, model })
  return text.trim()
    ? {
        ok: true,
        durationMs: performance.now() - started,
        textLength: text.trim().length,
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty transcript",
      }
}

export async function runTtsSmoke(
  speaker: Speaker,
  model: string,
  voice: string,
): Promise<SmokeResult> {
  const started = performance.now()
  const audio = await speaker.speak({
    text: "Poly is ready to help.",
    model,
    voice,
    instructions: "Speak warmly and clearly.",
  })
  return audio.byteLength > 0
    ? {
        ok: true,
        durationMs: performance.now() - started,
        audioBytes: audio.byteLength,
      }
    : {
        ok: false,
        durationMs: performance.now() - started,
        reason: "empty audio",
      }
}
```

Keep CLI parsing and `main()` in the same focused file. Guard it with
`if (require.main === module)` because Functions compiles with Node16 modules.

- [ ] **Step 4: Add the smoke command**

In `functions/package.json`:

```json
"smoke:model": "npm run build && node lib/eval/smoke.js"
```

- [ ] **Step 5: Source the canonical local gateway config**

Update root `package.json` so `emulators:ai` loads the gateway file without
copying its token into the repository:

```json
"emulators:ai": ". \"$HOME/.config/truefoundry/gateway.env\"; export AI_API_KEY=\"$TFY_API_KEY\"; npm --prefix functions run build && PATH=\"$(/usr/libexec/java_home -v 21+ 2>/dev/null)/bin:$PATH\" npx -y firebase-tools@latest emulators:start --only auth,firestore,functions --project demo-willow"
```

The ignored `functions/.secret.local` must contain only the temporary direct
exceptions:

```dotenv
OPENAI_TTS_API_KEY=<dedicated direct TTS credential>
OPENAI_REALTIME_API_KEY=<dedicated direct Realtime credential>
```

Do not add these literal lines with real values to a tracked file.

- [ ] **Step 6: Update PolyLab setup copy**

Replace provider-specific general setup in `RunBanner` with:

```tsx
<p className="font-semibold">
  Live mode needs the Functions emulator and configured model credentials.
</p>
<pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
  {`# Gateway key is read from ~/.config/truefoundry/gateway.env
# Put only temporary direct TTS and Realtime keys in functions/.secret.local
npm run emulators:ai
# then, in another terminal:
npm run gallery   # or: npm run dev`}
</pre>
```

Change the health description from "calls OpenAI" to "calls the configured model
provider".

- [ ] **Step 7: Run tests and build**

Run:

```bash
npm --prefix functions test -- src/eval/smoke.test.ts
npm --prefix functions run build
npm run build
```

Expected: PASS and both builds exit 0.

- [ ] **Step 8: Commit**

```bash
git add functions/src/eval/smoke.ts functions/src/eval/smoke.test.ts functions/package.json package.json src/screens/PolyLab.tsx
git commit -m "feat(ai): add safe gateway capability smoke checks"
```

---

### Task 6: Text-model evaluation harness and reviewed report

**Files:**
- Create: `functions/src/eval/types.ts`
- Create: `functions/src/eval/fixtures.ts`
- Create: `functions/src/eval/validators.ts`
- Create: `functions/src/eval/validators.test.ts`
- Create: `functions/src/eval/run.ts`
- Create: `functions/src/eval/report.ts`
- Create: `functions/src/eval/report.test.ts`
- Modify: `functions/src/poly/score.ts`
- Modify: `functions/src/poly/score.test.ts`
- Modify: `functions/package.json`

**Interfaces:**
- Produces CLI: `npm --prefix functions run eval:models -- --models <csv>`
- Produces local JSON under `functions/.eval-results/`
- Produces reviewed Markdown at `docs/plans/2026-07-16-model-provider-evaluation.md`
- Consumes: existing `generateHint`, `probeQuestion`, and diagnostic scoring core

- [ ] **Step 1: Define exact evaluation types and fixtures**

Create `functions/src/eval/types.ts`:

```ts
export type EvalFeature = "hint" | "score" | "probe"

export interface EvalFixture {
  id: string
  feature: EvalFeature
  expected: Record<string, string>
  input: Record<string, unknown>
}

export interface EvalAttempt {
  fixtureId: string
  feature: EvalFeature
  model: string
  repetition: number
  passed: boolean
  reasons: string[]
  durationMs: number
  inputTokens: number | null
  outputTokens: number | null
}

export interface ModelSummary {
  model: string
  attempts: number
  passed: number
  passRate: number
  p95DurationMs: number
  inputTokens: number
  outputTokens: number
  reportedCostUsd: number | null
}

export interface EvalReport {
  campaignId: string
  runId: string
  startedAt: string
  models: string[]
  requestCap: number
  budgetCapUsd: number
  attempts: EvalAttempt[]
  summaries: ModelSummary[]
}
```

Create `functions/src/eval/fixtures.ts` with at least these reviewed cases:

```ts
import type { EvalFixture } from "./types"

export const EVAL_FIXTURES: EvalFixture[] = [
  {
    id: "hint-stack-order",
    feature: "hint",
    input: {
      stageId: "stacks-and-queues",
      skill: "stackConstruct",
      discipline: "stack",
      learnerOrder: ["A", "B", "C"],
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "hint-array-grow",
    feature: "hint",
    input: {
      stageId: "arrays",
      skill: "grow",
      discipline: "array",
      learnerOrder: ["grow the block by one slot"],
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "score-stack-covered",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation:
        "You can only reach the top card. New cards go on top, so the newest card is removed first.",
    },
    expected: { P1: "covered", P2: "covered", P3: "covered" },
  },
  {
    id: "score-queue-covered",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation:
        "Items join at the back and leave from the front, so they leave in the same order they arrived.",
    },
    expected: { P1: "covered", P2: "covered", P3: "covered" },
  },
  {
    id: "score-array-gap",
    feature: "score",
    input: {
      conceptId: "arrays",
      explanation: "The block is full, so adding one item needs more space.",
    },
    expected: { P1: "covered", P2: "missing", P3: "missing" },
  },
  {
    id: "probe-stack-p1",
    feature: "probe",
    input: {
      conceptId: "stacks",
      propositionId: "P1",
      explanation: "I know I can only touch the top card.",
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
]
```

- [ ] **Step 2: Write failing deterministic validator tests**

Create `functions/src/eval/validators.test.ts` for:

- exact score verdict agreement
- null hint or probe failure
- sentence-count failure
- p95 calculation using nearest-rank ordering
- summary pass-rate and token totals

Use this concrete score case:

```ts
expect(
  validateScore(
    {
      scores: [
        { id: "P1", verdict: "covered" },
        { id: "P2", verdict: "missing" },
        { id: "P3", verdict: "missing" },
      ],
      weakest: "P2",
    },
    { P1: "covered", P2: "missing", P3: "missing" },
  ),
).toEqual({ passed: true, reasons: [] })
```

- [ ] **Step 3: Expose score parseability without changing production results**

Replace the current `scoreExplanation` implementation in
`functions/src/poly/score.ts` with a diagnostic core plus the production wrapper:

```ts
export interface ScoreDiagnostic {
  result: ScoreResult
  parseable: boolean
}

export async function scoreExplanationDiagnostic(
  completer: Completer,
  model: string,
  args: ScoreArgs,
): Promise<ScoreDiagnostic> {
  const rubric = rubricFor(args.conceptId)
  if (!rubric) {
    return {
      result: { scores: [], weakest: null },
      parseable: true,
    }
  }
  const raw = await completer.complete({
    system: SYSTEM,
    user: buildUser(
      rubric,
      (args.explanation ?? "").slice(0, MAX_EXPLANATION),
    ),
    model,
  })
  try {
    return {
      result: normalize(rubric, extractJson(raw)),
      parseable: true,
    }
  } catch {
    return {
      result: allCovered(rubric),
      parseable: false,
    }
  }
}

export async function scoreExplanation(
  completer: Completer,
  model: string,
  args: ScoreArgs,
): Promise<ScoreResult> {
  return (await scoreExplanationDiagnostic(completer, model, args)).result
}
```

Extend `score.test.ts` to assert malformed output returns the same all-covered
production result with `parseable: false`. This prevents the evaluation harness
from mistaking the fail-soft fallback for a valid model response.

- [ ] **Step 4: Implement validators**

Create `functions/src/eval/validators.ts` with:

```ts
export interface Validation {
  passed: boolean
  reasons: string[]
}

export function validateScore(
  result: ScoreResult,
  expected: Record<string, string>,
): Validation {
  const actual = new Map(result.scores.map((score) => [score.id, score.verdict]))
  const reasons = Object.entries(expected)
    .filter(([id, verdict]) => actual.get(id) !== verdict)
    .map(
      ([id, verdict]) =>
        `${id}: expected ${verdict}, received ${actual.get(id) ?? "missing"}`,
    )
  return { passed: reasons.length === 0, reasons }
}

export function validateShortText(
  value: string | null,
  maxSentences: number,
): Validation {
  if (!value?.trim()) return { passed: false, reasons: ["empty result"] }
  const sentences = value.split(/[.!?]+/).filter((part) => part.trim()).length
  return sentences <= maxSentences
    ? { passed: true, reasons: [] }
    : {
        passed: false,
        reasons: [`expected at most ${maxSentences} sentences, received ${sentences}`],
      }
}

export function percentile95(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * 0.95) - 1]
}
```

Add `summarizeAttempts` using the `ModelSummary` shape from `types.ts`.

- [ ] **Step 5: Implement the opt-in runner**

Create `functions/src/eval/run.ts`. It must:

- parse `--models` as a comma-separated required list
- parse `--campaign` with default `model-provider-2026-07-16`
- default `--repetitions` to `3`
- default `--max-requests` to `100`
- default `--max-cost-usd` to `10`
- refuse more planned requests than `--max-requests`
- create a unique run ID before any paid call
- create one gateway completer per model with metadata:
  `feature`, `candidate`, `experiment_run`, and `fixture`
- call the existing pure `generateHint`, `scoreExplanationDiagnostic`, or
  `probeQuestion`
- record only validation reasons, durations, and usage metadata
- never record raw prompts, learner input, model output, keys, or headers
- stop on authentication or configuration errors
- write local JSON under `functions/.eval-results/<run-id>.json`
- render the reviewed Markdown report through `report.ts`, aggregating all raw
  runs from the same campaign

Use this dispatch shape:

```ts
async function evaluateFixture(
  completer: Completer,
  model: string,
  fixture: EvalFixture,
): Promise<Validation> {
  if (fixture.feature === "hint") {
    const result = await generateHint(
      completer,
      model,
      fixture.input as unknown as HintArgs,
    )
    return validateShortText(
      result.hint,
      Number(fixture.expected.maxSentences),
    )
  }
  if (fixture.feature === "score") {
    const diagnostic = await scoreExplanationDiagnostic(
      completer,
      model,
      fixture.input as unknown as ScoreArgs,
    )
    if (!diagnostic.parseable) {
      return { passed: false, reasons: ["unparseable response"] }
    }
    return validateScore(diagnostic.result, fixture.expected)
  }
  const result = await probeQuestion(
    completer,
    model,
    fixture.input as unknown as ProbeArgs,
  )
  return validateShortText(
    result.question,
    Number(fixture.expected.maxSentences),
  )
}
```

The OpenAI SDK response usage is not currently exposed through `Completer`.
Record token fields as `null` in this first harness rather than weakening the
production capability contract. Cost is populated from TrueFoundry metrics by
the operator step below.

- [ ] **Step 6: Write report redaction tests and renderer**

Create `functions/src/eval/report.test.ts`. Include sentinel strings resembling a
key, authorization header, prompt, and learner explanation in an in-memory object.
Assert `renderMarkdownReport` output contains none of them and does contain:

- run ID
- model IDs
- feature pass rates
- p95 latency
- request count
- cost status
- threshold decisions

Create `functions/src/eval/report.ts`. It must load every raw report with the same
`campaignId`, merge model summaries across those runs, and render:

```markdown
# Model Provider Evaluation

**Run:** `<run-id>`
**Campaign:** `<campaign-id>`
**Status:** Measured locally, pending owner review
**Request cap:** 100
**Budget cap:** 10 USD

## Candidate decisions

- `<model>`: `<pass/fail>` with aggregate pass rate and p95 latency

## Feature results

- Hint safety and format
- Score agreement and parseability
- Probe safety and format

## Cost verification

TrueFoundry reported cost: not yet synchronized

## Selection

No production override is applied until owner review.
```

The renderer must generate the concrete model rows from the campaign reports; it
must not write fixture inputs or outputs.

- [ ] **Step 7: Add the evaluation command**

In `functions/package.json`:

```json
"eval:models": "npm run build && node lib/eval/run.js"
```

- [ ] **Step 8: Run deterministic harness tests**

Run:

```bash
npm --prefix functions test -- src/poly/score.test.ts src/eval/validators.test.ts src/eval/report.test.ts
npm --prefix functions run build
```

Expected: PASS and TypeScript exits 0.

- [ ] **Step 9: Commit**

```bash
git add functions/src/eval functions/src/poly/score.ts functions/src/poly/score.test.ts functions/package.json
git commit -m "feat(ai): add bounded feature model evaluation harness"
```

---

### Task 7: Live gateway smoke, candidate evaluation, and TTS decision

**Files:**
- Create: `docs/plans/2026-07-16-model-provider-evaluation.md`
- Create: `functions/src/eval/metrics.ts`
- Create: `functions/src/eval/metrics.test.ts`
- Modify: `functions/src/eval/run.ts`
- Modify: `functions/src/eval/run.test.ts`
- Modify: `functions/src/eval/report.ts`
- Modify: `functions/src/eval/report.test.ts`
- Modify: `functions/src/eval/types.ts`
- Modify: `functions/src/eval/validators.ts`
- Modify: `functions/.env.example`
- Modify: `functions/src/modelConfig.ts` only if TTS moves to the gateway
- Modify: `functions/src/modelConfig.test.ts` only if TTS moves to the gateway
- Modify: `functions/src/poly/speak.ts` only if TTS moves to the gateway
- Modify: `docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md`
- Modify: `docs/architecture.md`

**Interfaces:**
- Consumes: smoke and evaluation CLIs
- Produces: reviewed evidence for production model assignments
- Produces one TTS decision: gateway-compatible or documented direct exception

- [ ] **Step 1: Prepare local secrets without printing them**

In the current shell:

```bash
set -a
. "$HOME/.config/truefoundry/gateway.env"
export AI_API_KEY="$TFY_API_KEY"
export AI_PROVIDER=truefoundry
export AI_BASE_URL="$OPENAI_BASE_URL"
# Set this separately to the full control-plane metrics query endpoint.
export AI_METRICS_URL="https://control-plane.example.com/api/svc/v1/llm-gateway/metrics/query"
set +a
```

Confirm only presence and never print values:

```bash
test -n "$AI_API_KEY" && test -n "$AI_BASE_URL" && test -n "$AI_METRICS_URL"
```

Expected: exit 0 with no output.

`AI_METRICS_URL` is not derived from `AI_BASE_URL`. The current local gateway
environment does not provide the control-plane URL, so `eval:models` must fail
closed until an operator supplies this non-secret endpoint explicitly.

- [ ] **Step 2: Smoke-test baseline text and batch STT**

Run:

```bash
npm --silent --prefix functions run smoke:model -- text openai-group/gpt-5.4-nano
```

Expected: JSON with `"status":"ok"`, the selected model, duration, and response byte
count. No response text or key appears.

Create a clean local STT fixture with protected synthetic text, then convert the
macOS `say` output to a supported WAV. The fixture text is intentionally not
recorded in this plan:

```bash
mkdir -p functions/.eval-results
test -n "$SYNTHETIC_STT_TEXT"
say -o functions/.eval-results/poly-clean.aiff "$SYNTHETIC_STT_TEXT"
afconvert -f WAVE -d LEI16@16000 functions/.eval-results/poly-clean.aiff functions/.eval-results/poly-clean.wav
npm --silent --prefix functions run smoke:model -- stt openai-group/whisper-1 .eval-results/poly-clean.wav
```

Expected: JSON with `"status":"ok"`, duration, and transcript length. The transcript
itself is not printed.

The `.eval-results/...` argument is relative to the Functions working directory
used by `npm --prefix functions`. Do not pass
`functions/.eval-results/...`, which resolves to a nonexistent nested path.

Do not run this paid smoke until `AI_METRICS_URL` is configured and the metrics
preflight succeeds.

- [ ] **Step 3: Probe both gateway TTS candidates**

Run separately:

```bash
npm --silent --prefix functions run smoke:model -- tts gemini-group/gemini-2.5-flash-preview-tts
npm --silent --prefix functions run smoke:model -- tts gemini-group/gemini-2.5-pro-preview-tts
```

For each candidate, record:

- endpoint success or redacted error class
- non-empty binary audio
- returned format and browser playback
- whether voice controls are accepted
- whether `instructions` are accepted
- duration

Decision:

- If a candidate passes every check, set `AI_TTS_MODEL` to the cheapest passing
  candidate in `functions/.env.example`. In `polySpeak`, bind `AI_API_KEY`, build
  settings with `resolveProviderSettings(AI_API_KEY.value(), metadata)`, and pass
  those settings to `createSpeaker`. Remove `OPENAI_TTS_API_KEY` from
  `modelConfig.ts`, `modelConfig.test.ts`, the callable secret binding, and local
  setup guidance in the same focused commit.
- If neither passes, retain the current direct TTS path and record the exact
  failed compatibility checks in the design and evaluation report. Do not add a
  speculative translation layer.

- [ ] **Step 4: Run the bounded text candidate experiment**

Run one model at a time. The runner must preflight cumulative campaign metrics
before constructing a model client, then reconcile remote request count, token
usage, and `costInUSD` after every fixture attempt before another paid request:

```bash
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models openai-group/gpt-5.4-nano --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models openai-group/gpt-5.4-mini --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models gemini-group/gemini-3.5-flash --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models claude-group/claude-haiku-4-5 --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models bedrock-oss-group/deepseek-v3.2 --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models aws-bedrock/qwen.qwen3-32b-v1-0 --repetitions 3 --max-requests 100 --max-cost-usd 10
npm --prefix functions run eval:models -- --campaign model-provider-2026-07-16 --models aws-bedrock/mistral.ministral-3-3b-instruct --repetitions 3 --max-requests 100 --max-cost-usd 10
```

Each request carries `campaign`, `experiment_run`, `feature`, `candidate`, and
`fixture` metadata. Missing metrics configuration, authentication or endpoint
failure, malformed values, and ingestion lag beyond the bounded poll timeout all
abort before another paid call. The cumulative campaign cost gate includes prior
one-model invocations.

Historical note: the seven 2026-07-16 batches enforced the request cap but ran
before monetary enforcement existed. Their actual cumulative spend remains
unverifiable because the correct control-plane metrics URL is unavailable. Do
not claim that those runs stayed below 10 USD.

- [ ] **Step 5: Review outputs and synchronize cost**

For each model:

- inspect every failed fixture by rerunning it manually in a protected session
- review at least one passing output per feature
- copy only synchronized aggregate TrueFoundry tokens and cost into the generated
  report
- remove "pending owner review" only after the owner accepts the sampled quality

Apply the design thresholds:

- hints: zero giveaway failures, at least 95 percent useful/format pass, p95 at or
  below 2.5 seconds
- scores: at least 99 percent parseable, at least 95 percent reviewed agreement,
  p95 at or below 3 seconds
- probes: zero direct proposition leaks, at least 95 percent format pass, p95 at
  or below 2.5 seconds

Choose lowest cost, then latency, then protocol simplicity among passing models.

- [ ] **Step 6: Apply only evidence-backed overrides**

Keep:

```dotenv
AI_TEXT_MODEL=openai-group/gpt-5.4-nano
```

unless Nano fails a shared baseline threshold. Add `AI_HINT_MODEL`,
`AI_SCORE_MODEL`, or `AI_PROBE_MODEL` to `functions/.env.example` only when the
reviewed report shows a material role-specific win. Record the exact selected
model and reason in the evaluation report and design spec.

- [ ] **Step 7: Update architecture and design status**

Update `docs/architecture.md` to show:

- text and batch STT through the configured gateway
- selected model IDs by role
- TTS as gateway or direct based on the smoke decision
- Realtime as a direct OpenAI exception
- separate server-side secrets
- unchanged browser callable boundary

Update the design spec capability status labels to one of:

- smoke-tested
- selected
- deployed
- retained as direct exception

Do not describe an untested model as selected.

- [ ] **Step 8: Commit the reviewed evidence**

```bash
git add docs/plans/2026-07-16-model-provider-evaluation.md docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md docs/architecture.md functions/.env.example
git commit -m "docs(ai): record gateway model evaluation and assignments"
```

If TTS moved to the gateway, also stage `functions/src/modelConfig.ts`,
`functions/src/modelConfig.test.ts`, and `functions/src/poly/speak.ts`, then use
the commit message `feat(ai): move Poly speech to the selected gateway model`.

---

### Task 8: PolyLab diagnostics and current operator documentation

**Files:**
- Modify: `src/screens/PolyLab.tsx`
- Modify: `docs/architecture.md`
- Modify: historical setup docs containing active `OPENAI_API_KEY` instructions

**Interfaces:**
- Consumes: `HealthResult.provider` and `HealthResult.model`
- Produces: provider-neutral development diagnostics

- [ ] **Step 1: Verify provider diagnostics and remove stale provider claims**

Confirm the Task 3 mock returns `provider: "mock"` and the health panel renders
provider before model. Remove remaining production-facing claims that the general
model path is OpenAI. Keep direct Realtime wording only where it accurately
describes the exception.

- [ ] **Step 2: Re-run the browser provider-diagnostic test**

Run the `polyClient.test.ts` assertion added in Task 3. Do not add provider
routing logic to the browser.

```bash
npm test -- src/lib/ai/polyClient.test.ts
```

Expected: PASS.

- [ ] **Step 3: Supersede unsafe historical setup snippets**

Search:

```bash
rg 'OPENAI_API_KEY|OpenAI key|calls OpenAI' docs src/screens/PolyLab.tsx
```

For current operator instructions, replace the general direct key with:

- gateway key sourced from `~/.config/truefoundry/gateway.env`
- `AI_API_KEY` for Firebase production secret setup
- dedicated temporary direct TTS and Realtime secret names

Historical plans remain historical. Add a short note at their first active setup
instruction:

```markdown
> Superseded on 2026-07-16 by the provider-neutral gateway migration. Do not use
> the general `OPENAI_API_KEY` setup below for current environments.
```

- [ ] **Step 4: Run browser tests, build, lint, and docs scans**

Run:

```bash
npm test -- src/lib/ai/polyClient.test.ts
npm run build
npm run lint
rg 'OPENAI_API_KEY="sk-' docs src
```

Expected: tests, build, and lint PASS. The final search returns only deliberately
superseded historical examples, each adjacent to the supersession note, or no
matches.

- [ ] **Step 5: Commit**

```bash
git add src/screens/PolyLab.tsx docs
git commit -m "docs(ai): align PolyLab and setup guidance with provider config"
```

---

### Task 9: Full verification, production canary, and credential cleanup

**Files:**
- Modify only if verification finds a defect
- Update: `docs/architecture.md`
- Update: `docs/plans/2026-07-16-model-provider-evaluation.md`
- Update: `docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md`

**Interfaces:**
- Verifies all prior tasks
- Produces a deployed or explicitly blocked migration status

- [ ] **Step 1: Run the complete deterministic verification suite**

Run:

```bash
npm --prefix functions test
npm --prefix functions run build
npm test
npm run test:emulator
npm run build
npm run lint
```

Expected: every command exits 0. Record exact test counts in the implementation
handoff.

- [ ] **Step 2: Verify secret and literal hygiene**

Run repository scans that print paths, not values:

```bash
git grep -Il -E 'sk-(proj-)?[A-Za-z0-9_-]{20,}|tfy_[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,}' -- .
git log --all --oneline -S'sk-proj-' -- .
git log --all --oneline -S'tfy_va_' -- .
```

Expected: no tracked current-tree or history matches.

Confirm root `.env` no longer defines a private model key:

```bash
if rg -q '^(OPENAI|AI|TFY)_.*KEY=' .env; then
  printf '%s\n' "private model key remains in root .env"
  exit 1
fi
```

Expected: exit 0.

- [ ] **Step 3: Set production secrets interactively**

After explicit owner confirmation, run:

```bash
npx -y firebase-tools@latest functions:secrets:set AI_API_KEY
npx -y firebase-tools@latest functions:secrets:set OPENAI_TTS_API_KEY
npx -y firebase-tools@latest functions:secrets:set OPENAI_REALTIME_API_KEY
```

Paste values only into the CLI's hidden interactive prompt. Use the TrueFoundry
token for `AI_API_KEY`. Use dedicated, newly issued direct credentials for any
remaining TTS and Realtime exception. If TTS migrated to the gateway in Task 7,
do not create `OPENAI_TTS_API_KEY`.

- [ ] **Step 4: Deploy a canary only with owner approval**

Deploy the Functions after confirming the active Firebase project:

```bash
npx -y firebase-tools@latest use
npx -y firebase-tools@latest deploy --only functions
```

Expected: deployment succeeds and lists the seven existing callable names. Do
not deploy Hosting as part of this step.

- [ ] **Step 5: Verify the canary**

Use PolyLab Live mode and verify:

- health reports `provider: truefoundry` and the selected text model
- hints remain safe and useful
- scoring returns valid verdicts
- probes do not reveal the missing proposition
- batch STT returns a transcript
- TTS works through its selected path
- Realtime still uses a short-lived browser token
- deterministic lesson fallback works when the gateway is unavailable

Use TrueFoundry logs filtered by feature metadata to record:

- request count
- error rate
- p50 and p95 latency
- input and output token use
- reported cost

Do not copy prompts or learner text into the repository.

- [ ] **Step 6: Rotate and retire the old general OpenAI key**

Only after the canary passes and the owner confirms rollback readiness:

- rotate the old duplicated OpenAI key at the provider
- remove it from root `.env`
- replace the old `OPENAI_API_KEY` entry in `functions/.secret.local` with only
  the dedicated exception names still required
- confirm no callable binds `OPENAI_API_KEY`
- leave destruction of the remote legacy Firebase secret for a separate explicit
  owner-confirmed action after the observation window

Do not retain the old general key as an undocumented rollback mechanism.

- [ ] **Step 7: Final documentation update**

Set each capability in the design and architecture docs to its observed state:

- deployed through gateway
- retained as direct TTS exception
- retained as direct Realtime exception

Add the canary date, selected model IDs, aggregate metrics, and rollback settings
to the evaluation report. Do not include credentials or learner content.

- [ ] **Step 8: Commit final verified documentation**

```bash
git add docs/architecture.md docs/plans/2026-07-16-model-provider-evaluation.md docs/plans/specs/2026-07-16-model-provider-gateway-migration-design.md
git commit -m "docs(ai): record verified gateway cutover state"
```

---

## Final acceptance checklist

- [ ] Health, hints, scoring, and probes use the TrueFoundry gateway.
- [ ] Batch STT uses `openai-group/whisper-1` or a documented passing replacement.
- [ ] Every text role has a documented selected model and evaluation evidence.
- [ ] TTS is gateway-backed or documented as a direct exception with failed gate evidence.
- [ ] Realtime remains an isolated direct exception with a dedicated secret.
- [ ] Browser callable names and fail-soft behavior are unchanged.
- [ ] Provider changes are localized to `modelConfig.ts` and `modelProvider.ts`.
- [ ] Root `.env` contains no private model credential.
- [ ] No private provider key is tracked or present in git history.
- [ ] Paid evaluation is opt-in, capped, metadata-tagged, and secret-free.
- [ ] PolyLab reports provider and model diagnostics in development.
- [ ] Architecture, setup, evaluation, and design documentation match deployment.
- [ ] Full Functions, app, emulator, build, and lint verification passes.

## Follow-up plan trigger

Write a separate Realtime gateway implementation plan only when a smoke test
proves all of the following:

- short-lived browser authorization equivalent to the current ephemeral token
- no gateway master key in the browser
- supported browser WebRTC or an approved server relay
- compatible transcript deltas or a contained event adapter
- acceptable connection success rate and latency

If a gateway TTS candidate passes after this plan closes with a direct exception,
write a small TTS cutover plan that removes `OPENAI_TTS_API_KEY`, changes only the
neutral `Speaker` construction, reruns voice tests, and updates current docs.
