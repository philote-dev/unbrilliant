# Poly AI Diagnostics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local-only, scrollable Exchange Inspector that exposes the real model prompts, raw completions, score decompositions, and normalized Poly results for each workbench exchange.

**Architecture:** The emulator-only `polyWorkbenchRole` wraps its measured completer with an in-memory trace collector. It returns trace attempts and safe rubric decomposition only to the local workbench. `PolyLab` stores those diagnostics with its existing exchange history and renders them in a collapsible, fixed-height inspector between the selector card and interactive panels.

**Tech Stack:** TypeScript, Firebase callable Functions, React 19, existing Poly pure functions, Vitest, Testing Library, Playwright.

## Global Constraints

- Return diagnostics from `polyWorkbenchRole` only. Production `polyHint`, `polyScore`, and `polyProbe` contracts remain unchanged.
- Diagnostics are in-memory for one emulator request only. Do not log, persist, or send them to Firestore.
- Never include API keys, authorization headers, gateway metadata, provider request IDs, or raw SDK response objects.
- Include full local system prompt, user prompt, model ID, optional temperature, and raw text completion for every attempt.
- Preserve all existing hint safety checks, score normalization, probe safety checks, teach-back policy, and fallback behavior.
- The inspector must be collapsed until an exchange arrives and must scroll internally at a maximum 420px height.
- Do not use em dashes in code, copy, documentation, commits, or chat.
- Do not create a commit unless the owner explicitly asks for one.

---

## File Structure

| Path | Responsibility |
| --- | --- |
| `functions/src/polyWorkbench.ts` | Add trace attempt collection and rubric decomposition to the emulator-only result. |
| `functions/src/polyWorkbench.test.ts` | Assert trace fidelity, retry visibility, score decomposition, and no sensitive data. |
| `src/lib/ai/polyClient.ts` | Expose diagnostics types to the browser workbench. |
| `src/screens/polyLab/ExchangeInspector.tsx` | Render the scrollable local receipt list and selected exchange detail. |
| `src/screens/polyLab/ExchangeInspector.test.tsx` | Test receipt selection, prompt rendering, decomposition cards, and fixed scroll bounds. |
| `src/screens/PolyLab.tsx` | Place the inspector below the model-selector card and append each result to history. |
| `src/screens/PolyLab.test.tsx` | Verify an independent hint or score result populates the inspector without removing the interactive panels. |
| `docs/plans/specs/2026-07-20-poly-ai-diagnostics-design.md` | Record final verification evidence. |

## Task 1: Capture Local Workbench Exchanges

**Files:**
- Modify: `functions/src/polyWorkbench.ts`
- Modify: `functions/src/polyWorkbench.test.ts`

**Interfaces:**

```ts
export interface WorkbenchTraceAttempt {
  request: {
    system: string
    user: string
    model: string
    temperature?: number
  }
  rawResponse: string
}

export interface WorkbenchDecomposition {
  conceptId: string
  propositions: Array<{
    id: string
    text: string
    verdict: "covered" | "partial" | "missing" | null
    probeFocus: string
  }>
  selectedProbeId: string | null
}

export interface WorkbenchDiagnostics {
  attempts: WorkbenchTraceAttempt[]
  decomposition: WorkbenchDecomposition | null
}

export interface PolyWorkbenchResult {
  // Existing fields remain unchanged.
  diagnostics: WorkbenchDiagnostics
}
```

- [ ] **Step 1: Write failing diagnostics tests**

Add deterministic tests that inject measured completions:

```ts
it("returns the exact local request and raw response for a score exchange", async () => {
  const result = await runWorkbenchRole(scoreRequest, depsWith(
    '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"},{"id":"P3","verdict":"missing"}],"weakest":"P2"}',
  ))

  expect(result.diagnostics.attempts).toEqual([
    expect.objectContaining({
      request: expect.objectContaining({
        model: "openai-group/gpt-5.4-mini",
        system: expect.stringContaining("Score each proposition independently"),
        user: expect.stringContaining("Learner explanation:"),
        temperature: 0,
      }),
      rawResponse: expect.stringContaining('"P2","verdict":"missing"'),
    }),
  ])
})

it("returns every hint attempt when the first candidate is rejected", async () => {
  const result = await runWorkbenchRole(hintRequest, depsWith(
    "It is LIFO.",
    "Which card can you reach next?",
  ))

  expect(result.diagnostics.attempts).toHaveLength(2)
  expect(result.diagnostics.attempts[0].rawResponse).toBe("It is LIFO.")
  expect(result.diagnostics.attempts[1].rawResponse).toBe(
    "Which card can you reach next?",
  )
})

it("builds a score decomposition from normalized verdicts and authored probe focus", async () => {
  const result = await runWorkbenchRole(scoreRequest, depsWith(scoreJson))

  expect(result.diagnostics.decomposition).toMatchObject({
    conceptId: "stacks",
    selectedProbeId: "P2",
    propositions: [
      { id: "P1", verdict: "covered" },
      { id: "P2", verdict: "missing", probeFocus: expect.stringContaining("physical part") },
      { id: "P3", verdict: "missing" },
    ],
  })
})
```

- [ ] **Step 2: Run the diagnostics tests to verify failure**

Run: `npm --prefix functions test -- --run src/polyWorkbench.test.ts`  
Expected: FAIL because `diagnostics` and trace capture do not exist.

- [ ] **Step 3: Implement traceable measured-completer wrapping**

Replace the private usage-only tracker with a trace tracker that records input
and output before returning the same `Completer` interface expected by
`generateHint`, `scoreExplanationDiagnostic`, and `probeQuestion`:

```ts
interface TraceTracker {
  completer: Completer
  attempts(): WorkbenchTraceAttempt[]
  usage(): CompletionUsage
  requestCount(): number
}

function traceMeasuredCompleter(completer: MeasuredCompleter): TraceTracker {
  const recorded: WorkbenchTraceAttempt[] = []
  // Keep current token counting behavior.
  return {
    completer: {
      async complete(request) {
        const response = await completer.complete(request)
        recorded.push({
          request: {
            system: request.system,
            user: request.user,
            model: request.model,
            ...(request.temperature === undefined
              ? {}
              : { temperature: request.temperature }),
          },
          rawResponse: response.content,
        })
        return response.content
      },
    },
    attempts: () => recorded,
    usage: /* existing aggregation */,
    requestCount: /* existing counter */,
  }
}
```

Build score decomposition after the pure score call:

```ts
const rubric = rubricFor((request.input as ScoreArgs).conceptId)
const byId = new Map(scoreResult.scores.map((score) => [score.id, score.verdict]))
const decomposition = rubric
  ? {
      conceptId: rubric.conceptId,
      propositions: rubric.propositions.map((proposition) => ({
        id: proposition.id,
        text: proposition.text,
        verdict: byId.get(proposition.id) ?? null,
        probeFocus: proposition.probeFocus,
      })),
      selectedProbeId: scoreResult.weakest,
    }
  : null
```

For probe, use the selected proposition alone in `propositions` and set
`selectedProbeId` to its ID. For hints, set `decomposition: null`.

Do not add headers or metadata to a trace attempt. The only raw response is the
text content already returned by the model.

- [ ] **Step 4: Run diagnostics tests to verify success**

Run: `npm --prefix functions test -- --run src/polyWorkbench.test.ts`  
Expected: PASS.

- [ ] **Step 5: Build Functions**

Run: `npm --prefix functions run build`  
Expected: exit code 0.

## Task 2: Expose Trace Types to the Browser

**Files:**
- Modify: `src/lib/ai/polyClient.ts`
- Modify: `src/lib/ai/polyClient.test.ts`

- [ ] **Step 1: Write a failing typed callable test**

```ts
it("returns local diagnostics from the workbench callable", async () => {
  const { runPolyWorkbenchRole } = await import("./polyClient")
  mockCallable.mockResolvedValue({
    data: {
      role: "score",
      diagnostics: {
        attempts: [{ request: { system: "S", user: "U", model: "m" }, rawResponse: "{}" }],
        decomposition: { conceptId: "stacks", propositions: [], selectedProbeId: null },
      },
    },
  })

  await expect(runPolyWorkbenchRole(scoreRequest)).resolves.toMatchObject({
    diagnostics: { attempts: [{ rawResponse: "{}" }] },
  })
})
```

- [ ] **Step 2: Run client tests to verify failure**

Run: `npm test -- --run src/lib/ai/polyClient.test.ts`  
Expected: FAIL because the client result type lacks `diagnostics`.

- [ ] **Step 3: Add diagnostics interfaces to `polyClient.ts`**

Mirror `WorkbenchTraceAttempt`, `WorkbenchDecomposition`, and
`WorkbenchDiagnostics` as browser types, then add:

```ts
export interface PolyWorkbenchResult {
  // Existing fields remain unchanged.
  diagnostics: PolyWorkbenchDiagnostics
}
```

Do not reconstruct prompts in the browser. Render only the trace returned by
the emulator-only callable.

- [ ] **Step 4: Run client tests to verify success**

Run: `npm test -- --run src/lib/ai/polyClient.test.ts`  
Expected: PASS.

## Task 3: Render the Scrollable Exchange Inspector

**Files:**
- Create: `src/screens/polyLab/ExchangeInspector.tsx`
- Create: `src/screens/polyLab/ExchangeInspector.test.tsx`

**Interfaces:**

```ts
interface ExchangeInspectorProps {
  results: PolyWorkbenchResult[]
}
```

- [ ] **Step 1: Write failing inspector tests**

```tsx
it("opens after a receipt appears and keeps the transcript inside a fixed scroll region", () => {
  render(<ExchangeInspector results={[scoreResultWithDiagnostics]} />)

  expect(screen.getByText("Exchange Inspector")).toBeInTheDocument()
  expect(screen.getByText("Score · GPT-5.4 mini")).toBeInTheDocument()
  expect(screen.getByText("P2 missing")).toBeInTheDocument()
  expect(screen.getByText("What Poly sent")).toBeInTheDocument()
  expect(screen.getByText("What the model returned")).toBeInTheDocument()
  expect(screen.getByTestId("exchange-inspector")).toHaveClass("max-h-[420px]", "overflow-y-auto")
})

it("switches the detail view when another receipt is selected", async () => {
  render(<ExchangeInspector results={[hintResult, scoreResultWithDiagnostics]} />)

  await userEvent.click(screen.getByRole("button", { name: /Hint · Qwen3 32B/i }))
  expect(screen.getByText("Which card can you reach next?")).toBeInTheDocument()
  expect(screen.queryByText("P2 missing")).not.toBeInTheDocument()
})
```

- [ ] **Step 2: Run inspector tests to verify failure**

Run: `npm test -- --run src/screens/polyLab/ExchangeInspector.test.tsx`  
Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement a contained receipt inspector**

Use one `details` element with `open={results.length > 0}`. The scrollable
interior must use:

```tsx
<div
  data-testid="exchange-inspector"
  className="mt-4 grid max-h-[420px] overflow-y-auto rounded-2xl border border-border bg-muted/25 lg:grid-cols-[220px_minmax(0,1fr)]"
>
  {/* Receipt list and selected detail */}
</div>
```

The list button label is:

```ts
`${capitalize(result.role)} · ${result.model.label}`
```

The detail pane renders:

```tsx
<DiagnosticBlock title="What Poly sent" value={
  selected.diagnostics.attempts.map((attempt, index) =>
    `Attempt ${index + 1}\nSystem:\n${attempt.request.system}\n\nUser:\n${attempt.request.user}`,
  ).join("\n\n")
} />
<DiagnosticBlock
  title="What the model returned"
  value={selected.diagnostics.attempts.map((attempt) => attempt.rawResponse).join("\n\n")}
/>
<DiagnosticBlock
  title="What Poly used"
  value={JSON.stringify(selected.output, null, 2)}
/>
```

`DiagnosticBlock` uses `max-h-56 overflow-y-auto whitespace-pre-wrap
font-mono text-xs`, so each long text block has independent scrolling. Score
and probe results prepend a concept decomposition card list. Each card shows
proposition ID, text, verdict, and `probeFocus`. Hint results omit the
decomposition section.

- [ ] **Step 4: Run inspector tests to verify success**

Run: `npm test -- --run src/screens/polyLab/ExchangeInspector.test.tsx`  
Expected: PASS.

## Task 4: Place Inspector in the Existing Workbench

**Files:**
- Modify: `src/screens/PolyLab.tsx`
- Modify: `src/screens/PolyLab.test.tsx`

- [ ] **Step 1: Write a failing workbench integration test**

```tsx
it("adds an independent hint exchange to the inspector without removing teach-back panels", async () => {
  loadCatalog.mockResolvedValue(catalog)
  runRole.mockResolvedValue(hintResultWithDiagnostics)
  render(<PolyLab />)

  await userEvent.click(screen.getByRole("button", { name: "Get a hint" }))
  await waitFor(() => expect(screen.getByText("Exchange Inspector")).toBeInTheDocument())

  expect(screen.getByRole("heading", { name: "Teach-back: keyboard" })).toBeInTheDocument()
  expect(screen.getByRole("heading", { name: "Teach-back: voice" })).toBeInTheDocument()
})
```

- [ ] **Step 2: Run integration test to verify failure**

Run: `npm test -- --run src/screens/PolyLab.test.tsx`  
Expected: FAIL because `PolyLab` does not render `ExchangeInspector`.

- [ ] **Step 3: Insert the inspector without changing the panel grid**

Import `ExchangeInspector` and place it directly after the scenario/model
selector `<section>`:

```tsx
<section>{/* Scenario and model controls */}</section>
<ExchangeInspector results={results} />
<div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
  {/* Existing Hint, keyboard, voice, and cost layout remains unchanged */}
</div>
```

The existing `onResult` callbacks already append to `results`; do not change
their model routing, checkpoint behavior, or cost ledger.

- [ ] **Step 4: Run integration test to verify success**

Run: `npm test -- --run src/screens/PolyLab.test.tsx src/screens/polyLab/ExchangeInspector.test.tsx`  
Expected: PASS.

## Task 5: Verify Local Diagnostics and Update Documentation

**Files:**
- Modify: `docs/plans/specs/2026-07-20-poly-ai-diagnostics-design.md`

- [ ] **Step 1: Run all automated verification**

Run:

```bash
npm --prefix functions test
npm --prefix functions run build
npm test
npm run build
npm run lint
git diff --check
```

Expected: all tests and builds pass. Report pre-existing lint warnings
separately from introduced errors.

- [ ] **Step 2: Validate the local gallery**

Run:

```bash
npm run emulators:ai
npm run gallery
```

At `http://localhost:5174/gallery.html`, open Features → Poly AI. Submit:

```text
A stack is a data structure that operates on a first in last out policy.
```

Confirm:

1. The Exchange Inspector opens after the score response.
2. Its score receipt shows the full system prompt, rubric-bearing user prompt,
   raw JSON completion, and normalized result.
3. The decomposition shows P1 covered, P2 missing, P3 missing, and P2's
   authored access focus.
4. The next probe receipt shows its full prompt and raw question.
5. Inspector and detail blocks scroll internally.
6. Hint, keyboard, voice, and alternative-cost layout remain visible below or
   beside the inspector.
7. The displayed trace contains no API key, authorization header, or gateway
   metadata.

- [ ] **Step 3: Capture one curated screenshot**

Use Playwright:

```ts
await page.screenshot({
  path: "docs/reference/poly-ai-exchange-inspector.png",
  fullPage: true,
})
```

Reuse the same filename when refreshing the reference. Delete the prior image
if it no longer represents the implemented inspector.

- [ ] **Step 4: Update design status**

Set the diagnostics design status to:

```md
**Status:** Implemented locally and verified
```

Add a short record confirming that traces are emulator-only, in-memory, and
exclude keys, headers, metadata, and persistence.
