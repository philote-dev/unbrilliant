# Poly AI Diagnostics Design

**Date:** 2026-07-20
**Status:** Implemented locally and verified
**Scope:** Local Dev Gallery only

## Purpose

Make Poly's teach-back decomposition and model exchanges inspectable without
turning the gallery into a wall of logs or changing production learner flows.

The local workbench will show what the server actually sent to the model, the
raw response received, the normalized result used by Poly, and the rubric
decomposition behind a score or probe.

## Non-goals

- Persisting learner explanations, prompts, outputs, or traces.
- Exposing API keys, authorization headers, gateway metadata, or provider
  request IDs.
- Adding diagnostic data to production `polyHint`, `polyScore`, or `polyProbe`
  responses.
- Changing lesson verdicts, hints, or teach-back policy as part of this display
  work.

## Backend Trace Contract

The emulator-only `polyWorkbenchRole` response gains an optional `diagnostics`
object:

```ts
interface WorkbenchDiagnostics {
  attempts: Array<{
    request: {
      system: string
      user: string
      model: string
      temperature?: number
    }
    rawResponse: string
  }>
  decomposition: {
    conceptId: string
    propositions: Array<{
      id: string
      text: string
      verdict: "covered" | "partial" | "missing" | null
      probeFocus: string
    }>
    selectedProbeId: string | null
  } | null
}
```

Only the emulator callable returns this object. It is built in memory for the
single request and returned to the local browser. It is never logged, written to
Firestore, or added to production callable contracts.

For a hint:

- `attempts` contains each actual hint system and user prompt plus its raw
  model candidate. A giveaway retry therefore remains visible.
- `decomposition` is null because hints use withheld propositions rather than
  score verdicts.

For a score:

- `attempts` contains the actual score system and rubric-bearing user prompt
  plus the raw completion before JSON normalization.
- `decomposition` contains every rubric proposition, its normalized verdict,
  its authored probe focus, and the selected weakest proposition.

For a probe:

- `attempts` contains the actual probe system and authored-focus user prompt
  plus the model candidate question before safety cleanup.
- `decomposition` contains the selected missing proposition and its focus.

## UI Layout

Add a full-width **Exchange Inspector** immediately below the scenario and
model-selector card, before the existing hint and teach-back grid.

The inspector:

- Is collapsed before the first exchange.
- Opens automatically after an exchange and remains manually collapsible.
- Has a fixed maximum height of 420 CSS pixels and `overflow-y-auto`.
- Uses a left-side receipt list for exchanges and a right-side selected receipt
  detail view on desktop.
- Stacks receipt list above detail on narrow layouts.
- Keeps the existing hint panel, keyboard panel, voice panel, and alternative
  costs sidebar unchanged below it.

Each receipt row identifies:

- Role: Hint, Score, or Probe
- Selected model
- Scenario
- Latency, token count, and estimated cost
- A concise result label, such as `P1 covered · P2 missing` or
  `Probe P2`

The detail view has four sections:

1. **Concept breakdown**: proposition cards with text, verdict badge, and
   authored probe focus. Hidden for hint requests.
2. **What Poly sent**: full system and user prompt in a selectable,
   monospace, scrollable block.
3. **What the model returned**: raw completion in a second selectable,
   monospace, scrollable block.
4. **What Poly used**: normalized score, safe hint, or safe probe result.

The detail blocks have independent `max-height` limits so a large transcript
does not expand the gallery or push the interactive panels off-screen.

## Data Flow

```text
Poly panel
  -> polyWorkbenchRole
    -> traceable measured completer records request and raw completion
    -> existing hint, score, or probe pure function
    -> normalized feature result plus local diagnostics
  -> panel behavior remains unchanged
  -> PolyLab appends receipt to Exchange Inspector
```

The traceable completer is local to `polyWorkbench.ts`. Production provider
interfaces remain text-only and do not retain prompts or completions.

## Error Handling

- A missing diagnostics object shows `No local trace available` while retaining
  the regular result.
- A failed model request creates no receipt with prompt text.
- The inspector never renders request headers, keys, or metadata.
- The raw response is shown only after the emulator has returned a successful
  role result.

## Tests

- Backend tests prove diagnostics contain the exact request and raw response
  for all three roles.
- Backend tests prove the score decomposition includes every proposition and
  selected probe ID.
- Backend tests prove diagnostics do not contain known secret or header
  sentinels.
- UI tests prove a result adds a scrollable receipt, selecting it renders the
  full prompt and response, and the normal hint and teach-back panels remain
  available.
- UI tests prove score receipts show proposition verdicts and focus text.

## Verification

Start the emulator and gallery. Run a Stack order-only explanation, inspect the
score receipt, then inspect the focused P2 probe receipt. Confirm:

1. The receipt displays the exact score prompt and raw JSON response.
2. P1, P2, and P3 show their independent verdicts.
3. The probe receipt displays P2 and its authored access focus.
4. The inspector scrolls internally without changing the panel grid.
5. No key, authorization header, or gateway metadata appears.

## Verification Record

- `polyWorkbenchRole` returns full in-memory local trace attempts only from the
  emulator callable. Trace attempts include prompts, model ID, optional
  temperature, and raw text completion.
- A live Stack order-only score request returned P1 covered, P2 missing, and
  P3 missing with the full score prompt, raw JSON, and authored P2 probe focus.
- Trace data excludes authorization headers, gateway metadata, API keys, and
  persistence.
- The Exchange Inspector is capped to 420px with its own scroll. Prompt,
  response, and normalized-result blocks also scroll independently.
