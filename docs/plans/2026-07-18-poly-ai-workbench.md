# Poly AI Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Voice-path supersession, 2026-07-20:** The direct OpenAI TTS and Realtime
> instructions below are historical. Current source uses the gateway-backed TTS
> callable and server-side Realtime relay, with no selected TTS or Realtime
> model. Follow
> [`2026-07-20-voice-gateway-evaluation.md`](2026-07-20-voice-gateway-evaluation.md)
> for current evidence and blockers.

**Goal:** Replace separate Poly AI and Model Playground gallery entries with one local workbench that independently exercises hint, typed teach-back, and live voice teach-back using a persistent per-role text-model arrangement.

**Architecture:** Keep production Poly callables unchanged. Add one emulator-only, allowlisted text-role callable that wraps the existing pure hint, score, and probe functions and records usage. Refactor the tracked `PolyLab` screen into a thin workbench shell composed from scenario data, a persistent role-model strip, a hint panel, and two `PolyCheckpoint` panels that inject the selected local score and probe functions.

**Tech Stack:** React 19, TypeScript, Firebase callable Functions, OpenAI-compatible TrueFoundry gateway, existing direct OpenAI TTS and Realtime WebRTC paths, Vitest, Testing Library, Playwright.

## Global Constraints

- Keep deterministic lesson verdicts and mastery gates free of model calls.
- Keep teach-back non-gating: clear explanations pass locally, ambiguous explanations receive at most one probe, failures always permit Continue.
- Keep no-answer-giveaway hint verification and authored static fallback behavior.
- Per-role browser model choices work only while `FUNCTIONS_EMULATOR === "true"`.
- Never expose a gateway key, direct-provider key, arbitrary model ID, raw provider completion, or unrestricted prompt in the browser.
- Treat TTS and Realtime transcription as fixed direct OpenAI infrastructure. Do not add a gateway selector for either.
- Label all cost values as estimates, not TrueFoundry billed cost.
- Do not use em dashes in code, copy, documentation, commits, or chat.
- `src/dev/` and `gallery.html` are intentionally gitignored. Update their local registration only after tracked tests and workbench code exist.
- Do not create a git commit unless the owner explicitly asks for one.

---

## File Structure

| Path | Responsibility |
| --- | --- |
| `functions/src/polyWorkbench.ts` | Emulator-only catalog and role callable validation, single-role execution, usage accumulation, and response construction. |
| `functions/src/polyWorkbench.test.ts` | Unit tests for allowlist, emulator guard, role routing, safety-normalized output, usage, and cost estimate. |
| `functions/src/index.ts` | Exports the new local workbench callable. |
| `src/lib/ai/polyClient.ts` | Browser request and response types plus `loadPolyWorkbenchCatalog()` and `runPolyWorkbenchRole()`. |
| `src/lib/ai/polyClient.test.ts` | Ensures the browser invokes the local callable with typed data. |
| `src/screens/polyLab/scenarios.ts` | Shared Stacks and Queues scenario data plus safe role inputs. |
| `src/screens/polyLab/modelSelection.ts` | Role-model state types and fallback default IDs. The server catalog remains authoritative. |
| `src/screens/polyLab/RoleModelStrip.tsx` | Persistent Hint, Score, and Probe selectors plus fixed voice infrastructure disclosure. |
| `src/screens/polyLab/CostLedger.tsx` | Session totals grouped by text role and selected model, explicitly labeled as estimates. |
| `src/screens/polyLab/HintWorkbenchPanel.tsx` | Independent wrong-build hint tester with first hint and alternative angle. |
| `src/screens/polyLab/TeachbackWorkbenchPanel.tsx` | Configures real `PolyCheckpoint` in keyboard or voice mode with selected local score and probe functions. |
| `src/screens/PolyLab.tsx` | Thin workbench coordinator, shared scenario state, selected role models, panel error state, and cost session ledger. |
| `src/screens/PolyLab.test.tsx` | Integration tests proving independent panel operation and independent role routing. |
| `src/dev/galleryNav.ts` | Replaces the two local feature entries with the single Poly AI workbench entry. |
| `src/dev/GalleryApp.tsx` | Removes the obsolete Model Playground branch and keeps the Poly AI branch rendering the tracked workbench. |
| `src/dev/galleryNav.test.ts` | Expects one Poly AI feature entry rather than separate Poly AI and Model Playground items. |

## Task 1: Add an Emulator-only Text-role Runner

**Files:**
- Create: `functions/src/polyWorkbench.ts`
- Create: `functions/src/polyWorkbench.test.ts`
- Modify: `functions/src/index.ts`

**Interfaces:**
- Consumes: `AI_API_KEY`, `resolveProviderSettings()`, `createMeasuredCompleter()`, `generateHint()`, `scoreExplanationDiagnostic()`, `probeQuestion()`, `PLAYGROUND_MODELS`, and `estimateCostUsd()`.
- Produces:

```ts
export type PolyWorkbenchRole = "hint" | "score" | "probe"

export interface PolyWorkbenchRequest {
  role: PolyWorkbenchRole
  model: string
  scenarioId: "stacks" | "queues"
  input: Record<string, unknown>
}

export interface PolyWorkbenchResult {
  role: PolyWorkbenchRole
  model: PlaygroundModel
  output: HintResult | ScoreResult | ProbeResult
  durationMs: number
  requestCount: number
  usage: CompletionUsage
  estimatedCostUsd: number | null
}

export const polyWorkbenchRole: CallableFunction<PolyWorkbenchRequest, PolyWorkbenchResult>
export const polyWorkbenchCatalog: CallableFunction<Record<string, never>, PlaygroundModel[]>
```

- The callable receives one selected model, never an array. It does not replace `polyModelCompare`, which remains available for isolated multi-model evaluation.

- [ ] **Step 1: Write failing role-runner tests**

Create test helpers that inject a `MeasuredCompleter` and a clock. Add focused cases:

```ts
it("rejects a deployed invocation before resolving a provider", async () => {
  process.env.FUNCTIONS_EMULATOR = "false"
  await expect(polyWorkbenchRole.run(request("hint"))).rejects.toMatchObject({
    code: "failed-precondition",
  })
})

it("rejects an unapproved model without calling the gateway", async () => {
  expect(() =>
    parseWorkbenchRequest({ ...request("hint"), model: "unapproved/model" }),
  ).toThrow("approved model")
})

it("returns the server allowlist only from the emulator", async () => {
  process.env.FUNCTIONS_EMULATOR = "true"
  await expect(polyWorkbenchCatalog.run({})).resolves.toEqual(PLAYGROUND_MODELS)
})

it("runs the selected hint model through the existing giveaway-safe generator", async () => {
  const result = await runWorkbenchRole(request("hint"), fakeDependencies("A safe question?"))
  expect(result.output).toEqual({ hint: "A safe question?" })
  expect(result.model.id).toBe("aws-bedrock/qwen.qwen3-32b-v1-0")
})

it("returns normalized score output and accumulated token usage", async () => {
  const result = await runWorkbenchRole(request("score"), fakeDependencies(scoreJson, {
    prompt_tokens: 80,
    completion_tokens: 22,
    total_tokens: 102,
  }))
  expect(result.output).toEqual({
    scores: [
      { id: "P1", verdict: "covered" },
      { id: "P2", verdict: "covered" },
      { id: "P3", verdict: "covered" },
    ],
    weakest: null,
  })
  expect(result.usage).toEqual({ inputTokens: 80, outputTokens: 22, totalTokens: 102 })
})
```

- [ ] **Step 2: Run the role-runner tests to verify they fail**

Run: `npm --prefix functions test -- --run src/polyWorkbench.test.ts`  
Expected: FAIL because `polyWorkbench.ts`, `parseWorkbenchRequest`, `runWorkbenchRole`, and `polyWorkbenchRole` do not exist.

- [ ] **Step 3: Implement bounded role parsing and execution**

Create `functions/src/polyWorkbench.ts`. Reuse, but do not export or weaken, the input caps already enforced by production feature functions.

```ts
const ROLES = new Set<PolyWorkbenchRole>(["hint", "score", "probe"])
const SCENARIOS = new Set(["stacks", "queues"])

export function parseWorkbenchRequest(raw: unknown): PolyWorkbenchRequest {
  if (!isRecord(raw) || !ROLES.has(raw.role as PolyWorkbenchRole)) {
    throw new Error("role is not supported")
  }
  if (typeof raw.scenarioId !== "string" || !SCENARIOS.has(raw.scenarioId)) {
    throw new Error("scenario is not supported")
  }
  if (typeof raw.model !== "string" || !modelFor(raw.model)) {
    throw new Error("Select an approved model")
  }
  return {
    role: raw.role as PolyWorkbenchRole,
    model: raw.model,
    scenarioId: raw.scenarioId as "stacks" | "queues",
    input: parseRoleInput(raw.role as PolyWorkbenchRole, raw.input),
  }
}
```

Implement `runWorkbenchRole()` with the existing measured-completer usage tracker. Route:

```ts
if (request.role === "hint") {
  return generateHint(tracker.completer, request.model, request.input as HintArgs)
}
if (request.role === "score") {
  return (await scoreExplanationDiagnostic(
    tracker.completer,
    request.model,
    request.input as ScoreArgs,
  )).result
}
return probeQuestion(tracker.completer, request.model, request.input as ProbeArgs)
```

The callable must reject before provider construction when not in the Functions
emulator:

```ts
if (process.env.FUNCTIONS_EMULATOR !== "true") {
  throw new HttpsError(
    "failed-precondition",
    "Poly workbench is available only in the local emulator",
  )
}
```

Use metadata that includes `feature: "poly-workbench"`, `role`, `scenario`,
`candidate`, and a `randomUUID()` experiment run. Log only role, scenario,
model, and error class. Never log the learner explanation or output.

Export `polyWorkbenchRole` and `polyWorkbenchCatalog` from
`functions/src/index.ts`. The catalog callable applies the same emulator guard
and returns `PLAYGROUND_MODELS` unchanged. This makes the server allowlist the
only source for browser selector labels and reference prices.

- [ ] **Step 4: Run the role-runner tests to verify they pass**

Run: `npm --prefix functions test -- --run src/polyWorkbench.test.ts`  
Expected: PASS with all role validation, safety, usage, and emulator-only tests green.

- [ ] **Step 5: Build Functions**

Run: `npm --prefix functions run build`  
Expected: exit code 0.

- [ ] **Step 6: Do not commit**

Leave the working tree uncommitted unless the owner explicitly asks for a commit.

## Task 2: Add the Typed Browser Callable

**Files:**
- Modify: `src/lib/ai/polyClient.ts`
- Modify: `src/lib/ai/polyClient.test.ts`

**Interfaces:**
- Consumes: `PolyWorkbenchRequest` and `PolyWorkbenchResult` wire format from Task 1.
- Produces:

```ts
export type PolyWorkbenchRole = "hint" | "score" | "probe"

export interface PolyWorkbenchRequest {
  role: PolyWorkbenchRole
  model: string
  scenarioId: "stacks" | "queues"
  input: Record<string, unknown>
}

export interface PolyWorkbenchResult {
  role: PolyWorkbenchRole
  model: ModelPlaygroundResult["model"]
  output: HintResponse | ScoreResponse | ProbeResponse
  durationMs: number
  requestCount: number
  usage: ModelPlaygroundResult["usage"]
  estimatedCostUsd: number | null
}

export async function runPolyWorkbenchRole(
  request: PolyWorkbenchRequest,
): Promise<PolyWorkbenchResult>

export async function loadPolyWorkbenchCatalog(): Promise<PolyWorkbenchResult["model"][]>
```

- [ ] **Step 1: Write the failing client test**

Add a test beside the existing callable client tests:

```ts
it("runs one selected role through the emulator-only workbench callable", async () => {
  const { runPolyWorkbenchRole } = await import("./polyClient")
  mockCallable.mockResolvedValue({ data: { role: "hint", output: { hint: "Look at the top." } } })

  await expect(
    runPolyWorkbenchRole({
      role: "hint",
      model: "aws-bedrock/qwen.qwen3-32b-v1-0",
      scenarioId: "stacks",
      input: {
        stageId: "stacks-and-queues",
        skill: "stackConstruct",
        discipline: "stack",
        learnerOrder: ["A", "B", "C"],
      },
    }),
  ).resolves.toMatchObject({ role: "hint", output: { hint: "Look at the top." } })

  expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), "polyWorkbenchRole")
})

it("loads selector options from the emulator-only server catalog", async () => {
  const { loadPolyWorkbenchCatalog } = await import("./polyClient")
  mockCallable.mockResolvedValue({ data: [{ id: "openai-group/gpt-5.4-nano", label: "GPT-5.4 nano" }] })

  await expect(loadPolyWorkbenchCatalog()).resolves.toEqual([
    { id: "openai-group/gpt-5.4-nano", label: "GPT-5.4 nano" },
  ])
  expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), "polyWorkbenchCatalog")
})
```

- [ ] **Step 2: Run the client test to verify it fails**

Run: `npm test -- --run src/lib/ai/polyClient.test.ts`  
Expected: FAIL because `runPolyWorkbenchRole` and its workbench types do not exist.

- [ ] **Step 3: Implement the typed callable helper**

Add local request and result types to `polyClient.ts` and use the existing
callable style:

```ts
export async function runPolyWorkbenchRole(
  request: PolyWorkbenchRequest,
): Promise<PolyWorkbenchResult> {
  const callable = httpsCallable<PolyWorkbenchRequest, PolyWorkbenchResult>(
    functions,
    "polyWorkbenchRole",
  )
  return (await callable(request)).data
}

export async function loadPolyWorkbenchCatalog(): Promise<PolyWorkbenchResult["model"][]> {
  const callable = httpsCallable<Record<string, never>, PolyWorkbenchResult["model"][]>(
    functions,
    "polyWorkbenchCatalog",
  )
  return (await callable({})).data
}
```

Do not add a model parameter to `requestHint`, `scoreExplanation`, or
`requestProbe`. Those remain production-safe role-configured APIs.

- [ ] **Step 4: Run the client test to verify it passes**

Run: `npm test -- --run src/lib/ai/polyClient.test.ts`  
Expected: PASS.

- [ ] **Step 5: Do not commit**

Leave the working tree uncommitted unless the owner explicitly asks for a commit.

## Task 3: Extract Shared Workbench Data and Independent Panels

**Files:**
- Create: `src/screens/polyLab/modelSelection.ts`
- Create: `src/screens/polyLab/scenarios.ts`
- Create: `src/screens/polyLab/RoleModelStrip.tsx`
- Create: `src/screens/polyLab/CostLedger.tsx`
- Create: `src/screens/polyLab/HintWorkbenchPanel.tsx`
- Create: `src/screens/polyLab/TeachbackWorkbenchPanel.tsx`
- Create: `src/screens/polyLab/RoleModelStrip.test.tsx`
- Create: `src/screens/polyLab/CostLedger.test.tsx`
- Create: `src/screens/polyLab/HintWorkbenchPanel.test.tsx`
- Create: `src/screens/polyLab/TeachbackWorkbenchPanel.test.tsx`

**Interfaces:**
- Consumes: `runPolyWorkbenchRole()` from Task 2 and real `PolyCheckpoint`.
- Produces:

```ts
export type PolyScenarioId = "stacks" | "queues"
export type RoleModels = {
  hint: string
  score: string
  probe: string
}

export const DEFAULT_ROLE_MODELS: RoleModels = {
  hint: "aws-bedrock/qwen.qwen3-32b-v1-0",
  score: "openai-group/gpt-5.4-mini",
  probe: "openai-group/gpt-5.4-mini",
}

export interface PolyScenario {
  id: PolyScenarioId
  label: string
  hint: HintRequest
  teachback: {
    conceptId: "stacks" | "queues"
    conceptName: string
    prompt: string
  }
}
```

- [ ] **Step 1: Write the failing panel tests**

Write isolated tests for each public behavior:

```tsx
it("changes only the score model when its selector changes", async () => {
  const models = {
    hint: "openai-group/gpt-5.4-nano",
    score: "openai-group/gpt-5.4-nano",
    probe: "openai-group/gpt-5.4-nano",
  }
  const onChange = vi.fn()
  render(
    <RoleModelStrip
      catalog={[
        { id: "openai-group/gpt-5.4-nano", label: "GPT-5.4 nano", inputUsdPerMillion: 0.2, outputUsdPerMillion: 1.25, priceReference: "OpenAI list price" },
        { id: "aws-bedrock/qwen.qwen3-32b-v1-0", label: "Qwen3 32B", inputUsdPerMillion: 0.2, outputUsdPerMillion: 0.78, priceReference: "AWS Bedrock US list price" },
      ]}
      models={models}
      onChange={onChange}
    />,
  )

  await userEvent.selectOptions(screen.getByLabelText("Score model"), "aws-bedrock/qwen.qwen3-32b-v1-0")
  expect(onChange).toHaveBeenCalledWith({
    ...models,
    score: "aws-bedrock/qwen.qwen3-32b-v1-0",
  })
})

it("runs the selected hint model without mounting either teach-back panel", async () => {
  render(<HintWorkbenchPanel scenario={STACKS} model="aws-bedrock/qwen.qwen3-32b-v1-0" />)
  await userEvent.click(screen.getByRole("button", { name: "Get a hint" }))
  await waitFor(() =>
    expect(runPolyWorkbenchRole).toHaveBeenCalledWith(
      expect.objectContaining({ role: "hint", model: "aws-bedrock/qwen.qwen3-32b-v1-0" }),
    ),
  )
})

it("injects independently selected score and probe models into a keyboard checkpoint", async () => {
  render(
    <TeachbackWorkbenchPanel
      scenario={STACKS}
      mode="keyboard"
      models={{ score: "aws-bedrock/qwen.qwen3-32b-v1-0", probe: "bedrock-oss-group/deepseek-v3.2" }}
    />,
  )
  await userEvent.type(screen.getByRole("textbox", { name: /your explanation/i }), "I only reach the top.")
  await userEvent.click(screen.getByRole("button", { name: "Submit" }))
  await waitFor(() =>
    expect(runPolyWorkbenchRole).toHaveBeenCalledWith(
      expect.objectContaining({ role: "score", model: "aws-bedrock/qwen.qwen3-32b-v1-0" }),
    ),
  )
})

it("labels missing token usage as unavailable rather than a cost", () => {
  render(
    <CostLedger
      results={[
        {
          role: "probe",
          model: { id: "aws-bedrock/qwen.qwen3-32b-v1-0", label: "Qwen3 32B" },
          estimatedCostUsd: null,
        },
      ]}
    />,
  )
  expect(screen.getByText("Unavailable")).toBeInTheDocument()
  expect(screen.getByText(/estimate, not invoice/i)).toBeInTheDocument()
})
```

- [ ] **Step 2: Run the panel tests to verify they fail**

Run:
`npm test -- --run src/screens/polyLab/RoleModelStrip.test.tsx src/screens/polyLab/HintWorkbenchPanel.test.tsx src/screens/polyLab/TeachbackWorkbenchPanel.test.tsx`  
Expected: FAIL because the workbench modules do not exist.

- [ ] **Step 3: Implement scenario and model catalog modules**

Keep these modules local and intentionally narrow:

```ts
export const POLY_SCENARIOS: readonly PolyScenario[] = [
  {
    id: "stacks",
    label: "Stacks",
    hint: {
      stageId: "stacks-and-queues",
      skill: "stackConstruct",
      discipline: "stack",
      learnerOrder: ["A", "B", "C"],
    },
    teachback: {
      conceptId: "stacks",
      conceptName: "stacks",
      prompt: "Explain why the newest card is the next one you can remove.",
    },
  },
  {
    id: "queues",
    label: "Queues",
    hint: {
      stageId: "stacks-and-queues",
      skill: "queueConstruct",
      discipline: "queue",
      learnerOrder: ["C", "B", "A"],
    },
    teachback: {
      conceptId: "queues",
      conceptName: "queues",
      prompt: "Explain why the longest-waiting item is served next.",
    },
  },
]
```

`modelSelection.ts` contains only `RoleModels`, `DEFAULT_ROLE_MODELS`, and a
small `modelsAreAvailable()` helper. `PolyLab` loads the actual option list
from `loadPolyWorkbenchCatalog()` on mount. Do not offer an arbitrary-ID field
or duplicate provider prices in the browser.

- [ ] **Step 4: Implement the selector strip and fixed infrastructure disclosure**

Render three accessible `<select>` controls labeled `Hint model`, `Score model`,
and `Probe model`. Accept a `catalog: PolyWorkbenchResult["model"][]` prop and
render each server-provided label and rate. Disable all selectors until the
catalog has loaded. Beneath the text selectors, show read-only copy:

```tsx
<p className="text-xs text-muted-foreground">
  Voice prompt and live transcription use the current direct OpenAI infrastructure.
  Only text roles are model experiments here.
</p>
```

- [ ] **Step 5: Implement independent hint and teach-back panels**

`HintWorkbenchPanel` keeps local `hints`, `loading`, and `error` state. Its
request must include the selected hint model:

```ts
const result = await runPolyWorkbenchRole({
  role: "hint",
  model,
  scenarioId: scenario.id,
  input: {
    ...scenario.hint,
    priorHint: hints.at(-1),
  },
})
setHints((current) => [...current, result.output.hint].filter(Boolean))
```

`TeachbackWorkbenchPanel` mounts the real checkpoint:

```tsx
<PolyCheckpoint
  conceptId={scenario.teachback.conceptId}
  conceptName={scenario.teachback.conceptName}
  uid={null}
  voice={mode === "voice"}
  scoreExplanation={async (input) => {
    const result = await runPolyWorkbenchRole({
      role: "score",
      model: models.score,
      scenarioId: scenario.id,
      input,
    })
    return result.output as ScoreResponse
  }}
  requestProbe={async (input) => {
    const result = await runPolyWorkbenchRole({
      role: "probe",
      model: models.probe,
      scenarioId: scenario.id,
      input,
    })
    return result.output as ProbeResponse
  }}
  onDone={onDone}
/>
```

Do not replace `speakText`, `createRealtimeTranscriber`, or the checkpoint's
keyboard fallback. The real voice path remains the component's existing path.

Both panels accept:

```ts
onResult?: (result: PolyWorkbenchResult) => void
```

Call `onResult(result)` immediately after every completed local role request.
`CostLedger` groups results by `${role}:${model.id}`, sums only non-null
`estimatedCostUsd` values, and renders the model label, session estimate, and
gateway token totals with the fixed label `Estimate, not invoice`. If any
result in a group omits token usage, render `Unavailable` for that group
instead of a partial USD total.

- [ ] **Step 6: Run the panel tests to verify they pass**

Run:
`npm test -- --run src/screens/polyLab/RoleModelStrip.test.tsx src/screens/polyLab/HintWorkbenchPanel.test.tsx src/screens/polyLab/TeachbackWorkbenchPanel.test.tsx`  
Expected: PASS.

- [ ] **Step 7: Do not commit**

Leave the working tree uncommitted unless the owner explicitly asks for a commit.

## Task 4: Assemble the Single Poly AI Workbench and Register It Locally

**Files:**
- Modify: `src/screens/PolyLab.tsx`
- Create: `src/screens/PolyLab.test.tsx`
- Modify: `src/dev/galleryNav.ts`
- Modify: `src/dev/GalleryApp.tsx`
- Modify: `src/dev/galleryNav.test.ts`

**Interfaces:**
- Consumes: Task 3 scenario data, `RoleModels`, `RoleModelStrip`,
  `HintWorkbenchPanel`, and `TeachbackWorkbenchPanel`.
- Produces: The existing `PolyLab` export becomes the one combined workbench.

- [ ] **Step 1: Write the failing workbench and navigation tests**

Add a screen-level test that proves independent activity:

```tsx
it("keeps keyboard and voice teach-back panels independent", async () => {
  render(<PolyLab />)
  expect(screen.getByRole("heading", { name: "Teach-back: keyboard" })).toBeInTheDocument()
  expect(screen.getByRole("heading", { name: "Teach-back: voice" })).toBeInTheDocument()

  await userEvent.click(screen.getByRole("button", { name: "Get a hint" }))
  expect(screen.getByRole("heading", { name: "Teach-back: keyboard" })).toBeInTheDocument()
  expect(screen.getByRole("heading", { name: "Teach-back: voice" })).toBeInTheDocument()
})
```

Update the navigation expectation:

```ts
expect(features.labels).toEqual([
  "Array skins",
  "Path",
  "Poly AI",
  "Retrieval",
  "Review flow",
])
expect(features.labels).not.toContain("Model Playground")
```

- [ ] **Step 2: Run the workbench and navigation tests to verify they fail**

Run:
`npm test -- --run src/screens/PolyLab.test.tsx src/dev/galleryNav.test.ts`  
Expected: FAIL because the screen still renders the previous diagnostic panels
and the local gallery still registers Model Playground.

- [ ] **Step 3: Refactor `PolyLab` into the coordinator**

Keep the existing exported `PolyLab` name. Replace panel-local global
mock/live mode with:

```ts
const [scenarioId, setScenarioId] = useState<PolyScenarioId>("stacks")
const [models, setModels] = useState<RoleModels>(DEFAULT_ROLE_MODELS)
const [catalog, setCatalog] = useState<PolyWorkbenchResult["model"][]>([])
const [history, setHistory] = useState<PolyWorkbenchResult[]>([])
const scenario = scenarioFor(scenarioId)
```

Render these independent sections in this order:

```tsx
<ScenarioSelector value={scenarioId} onChange={setScenarioId} />
<RoleModelStrip catalog={catalog} models={models} onChange={setModels} />
<HintWorkbenchPanel
  scenario={scenario}
  model={models.hint}
  onResult={(result) => setHistory((current) => [...current, result])}
/>
<TeachbackWorkbenchPanel
  key={`${scenario.id}-keyboard`}
  scenario={scenario}
  mode="keyboard"
  models={{ score: models.score, probe: models.probe }}
  onResult={(result) => setHistory((current) => [...current, result])}
/>
<TeachbackWorkbenchPanel
  key={`${scenario.id}-voice`}
  scenario={scenario}
  mode="voice"
  models={{ score: models.score, probe: models.probe }}
  onResult={(result) => setHistory((current) => [...current, result])}
/>
<CostLedger results={history} />
```

Show a single local-emulator setup banner. Retain the existing `back()`
behavior so `App.tsx` can keep using the `poly-lab` dev screen.

On mount, call `loadPolyWorkbenchCatalog()`. If it fails, show the returned
callable error in the setup banner and disable all three text panels. Once it
loads, replace any default role ID absent from the catalog with `catalog[0].id`.

- [ ] **Step 4: Replace local gallery registrations**

In gitignored `src/dev/galleryNav.ts`, remove the `model-playground` `InfraId`
and its `Features` navigation item. Keep `poly` pointing to `PolyLab`.

In gitignored `src/dev/GalleryApp.tsx`, remove the `ModelPlaygroundLab` import
and branch. Retain its `PolyLab` wrapper under the `poly` branch.

Update the tracked `galleryNav.test.ts` so the expected Features labels contain
only one `Poly AI` entry.

- [ ] **Step 5: Run the workbench and navigation tests to verify they pass**

Run:
`npm test -- --run src/screens/PolyLab.test.tsx src/dev/galleryNav.test.ts`  
Expected: PASS.

- [ ] **Step 6: Do not commit**

Leave the working tree uncommitted unless the owner explicitly asks for a commit.

## Task 5: Full Verification and Local Visual Review

**Files:**
- Modify: `docs/plans/specs/2026-07-18-poly-ai-workbench-design.md`

**Interfaces:**
- Consumes: completed Tasks 1 through 4.
- Produces: verified design status with current constraints recorded.

- [ ] **Step 1: Run focused suites**

Run:

```bash
npm --prefix functions test -- --run src/polyWorkbench.test.ts
npm test -- --run \
  src/lib/ai/polyClient.test.ts \
  src/screens/polyLab/RoleModelStrip.test.tsx \
  src/screens/polyLab/CostLedger.test.tsx \
  src/screens/polyLab/HintWorkbenchPanel.test.tsx \
  src/screens/polyLab/TeachbackWorkbenchPanel.test.tsx \
  src/screens/PolyLab.test.tsx \
  src/dev/galleryNav.test.ts
```

Expected: all targeted tests pass.

- [ ] **Step 2: Run full suites and builds**

Run:

```bash
npm --prefix functions test
npm --prefix functions run build
npm test
npm run build
npm run lint
```

Expected: all test suites and builds pass. Record only newly introduced lint
errors as blockers. Existing unrelated warnings may be reported separately.

- [ ] **Step 3: Run the local AI surface**

Run:

```bash
npm run emulators:ai
npm run gallery
```

At `http://localhost:5174/gallery.html`, open Features → Poly AI and verify:

1. Select Stacks, set different models for Hint, Score, and Probe, and confirm
   each request card reports its own selected model.
2. Run the hint panel without submitting either teach-back panel.
3. Run keyboard teach-back with a clear core explanation and confirm it passes
   without a score request.
4. Submit an ambiguous keyboard explanation and confirm at most one probe is
   requested before Continue appears.
5. Run the voice panel, grant microphone permission, confirm a transcript
   appears, and complete the same score flow.
6. Deny microphone permission in a fresh browser context and confirm keyboard
   fallback appears.
7. Confirm no hint contains the scenario's correct build order.
8. Confirm every cost card says estimate or unavailable, never billed cost.

- [ ] **Step 4: Capture one curated reference screenshot**

Use Playwright to capture the live Poly AI workbench after a safe hint result
and a visible cost card:

```ts
await page.screenshot({
  path: "docs/reference/poly-ai-workbench.png",
  fullPage: true,
})
```

Replace the same file on later validation. Delete it if the workbench changes
and it no longer represents the reviewed UI.

- [ ] **Step 5: Update the approved design status**

Change the design document header to:

```md
**Status:** Implemented locally and verified
```

Add a short verification record naming the selected local scenarios, tested
roles, voice outcome, and the statement that TTS and Realtime remain direct
exceptions. Do not claim a production model assignment unless the owner has
explicitly selected and configured one.

- [ ] **Step 6: Do not commit**

Leave the working tree uncommitted unless the owner explicitly asks for a commit.
