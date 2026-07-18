# Poly AI Workbench Design

**Date:** 2026-07-18  
**Status:** Approved design, pending written-spec review  
**Scope:** Local Dev Gallery only

## Purpose

Replace the separate Poly AI and Model Playground gallery entries with one
independent workbench for reviewing Poly's actual learner-facing behavior.

The workbench lets the owner select a text model for each role, use one shared
lesson context, and exercise hint, typed teach-back, and live voice teach-back
without forcing those activities into a sequence.

## Goals

- Keep one persistent model arrangement for text roles:
  - Hint model
  - Score model
  - Probe model
- Let every panel run independently.
- Reuse real lesson scenarios and the real `PolyCheckpoint` component.
- Test keyboard and actual voice interaction in the same workbench.
- Keep all experimental model choices local to the Firebase emulator.
- Preserve no-giveaway hint verification and non-gating teach-back behavior.
- Show the active model, output, latency, token usage, and estimated reference
  cost for each text request.

## Non-goals

- Changing production `polyHint`, `polyScore`, or `polyProbe` request contracts.
- Allowing arbitrary model IDs, prompts, or provider credentials in the browser.
- Moving TTS or Realtime speech recognition through the gateway.
- Turning Poly into a grading mechanism. Deterministic lesson verdicts and
  mastery gates remain model-free.

## Shared Workbench State

The new local `Poly AI` gallery tab owns one state object:

```ts
{
  scenario: "stacks" | "queues",
  models: {
    hint: ApprovedModelId,
    score: ApprovedModelId,
    probe: ApprovedModelId,
  },
}
```

Changing a model updates only its named role. It does not reset output already
shown by the other panels. Switching the shared scenario resets each panel to
its authored fixture for that scenario.

The approved model catalog and price references come from one local source of
truth. The browser receives only model IDs that the emulator-only callable
allows.

## Shared Lesson Context

The initial scenarios are taken from Stacks & Queues:

| Context | Hint fixture | Teach-back concept |
| --- | --- | --- |
| Stacks | Wrong construct order: A, B, C | `stacks` |
| Queues | Wrong construct order: C, B, A | `queues` |

The hint panel shows the same goal and incorrect build learners see. The two
teach-back panels use the matching concept name and authored explanation
examples. These are independent fixtures, not steps in a required journey.

## Panels

### Model Strip

A persistent strip appears above all panels. It has three labeled selectors:
Hint, Score, and Probe. Each selector shows the approved model label and its
reference input and output prices.

The strip also states that its choices apply only to local text experiments.
Production role selection remains environment configuration until an owner
chooses and deploys a model assignment.

### Hint

The hint panel presents the selected scenario's wrong construct. It can request
the first hint and one alternate angle. Both calls use the selected Hint model.

Returned text passes the existing no-giveaway verifier before rendering. A
rejected or unavailable model result falls back to the authored static hint.

### Teach-back: Keyboard

The keyboard panel mounts the real `PolyCheckpoint` in keyboard mode and
injects emulator-only score and probe functions configured with the selected
Score and Probe models.

Clear core explanations pass locally without spending a text-model request.
For ambiguous answers, Poly may ask one focused follow-up. It always lets the
learner continue after that follow-up or an unavailable service.

### Teach-back: Voice

The voice panel mounts the same `PolyCheckpoint` with `voice={true}` and the
same selected Score and Probe model functions.

The prompt is spoken by the existing direct OpenAI TTS path. The learner's
voice is transcribed by the existing direct OpenAI Realtime path. The resulting
transcript follows the same pass-first and one-follow-up behavior as keyboard
input. If TTS, microphone permission, or Realtime transcription fails, the
component moves to its existing keyboard fallback.

TTS and Realtime model settings are displayed as fixed infrastructure, not
experiments. Their current gateway candidates did not establish endpoint
compatibility.

## Local Backend

Extend the existing emulator-only model-playground callable surface into focused
role calls. Each call accepts:

- A role: `hint`, `score`, or `probe`
- One allowlisted model ID
- A scenario-derived, size-bounded request

The callable:

1. Rejects deployed invocations through `FUNCTIONS_EMULATOR`.
2. Validates the role, model, and request shape.
3. Adds request metadata for the role, scenario, and experiment run.
4. Reuses the production pure functions for prompt building, safety checks,
   score normalization, and probe verification.
5. Returns only learner-safe rendered output, validation result, request count,
   latency, gateway-reported tokens, and estimated reference cost.

The API key stays in Firebase Functions. The browser never receives the
gateway key, raw provider response, or unrestricted prompt controls.

## Cost Reporting

For each text result, show:

- Client-visible result latency
- Gateway-reported input and output tokens when available
- Estimated USD based on the selected model's documented reference rates
- Session total by role and model

Every estimate is labeled as an estimate, not a billed TrueFoundry amount.
Gateway routing, pricing agreements, region, cache effects, and discounts can
change actual billed cost.

## Error Handling

- Invalid local requests return an explicit lab error and make no model request.
- Hint failures show the authored static fallback.
- Score and probe failures finish the non-gating checkpoint and allow Continue.
- Voice failures switch the panel to keyboard input.
- Missing gateway token usage renders cost as unavailable instead of inventing
  a number.

## Testing

- Backend tests prove each role rejects non-allowlisted models and deployed
  execution.
- Backend tests prove requested role models reach the appropriate pure feature
  function and that usage metadata is accumulated correctly.
- Component tests prove each panel can run without another panel being run.
- Component tests prove the model strip routes Hint, Score, and Probe choices
  independently.
- `PolyCheckpoint` tests retain pass-first, one-follow-up, keyboard, voice,
  and failure-to-continue behavior.
- Existing hint verifier tests retain no-answer-giveaway coverage.
- Gallery navigation tests verify the single combined tab replaces the two old
  entries.

## Verification

Run the targeted client and Functions tests, full client and Functions suites,
TypeScript builds, and lint. Start the local AI emulator and gallery, then
inspect:

1. Each role selector changes only its own request.
2. Hint, keyboard, and voice panels work independently.
3. Voice falls back to keyboard when unavailable.
4. Hint output does not disclose the solution.
5. Cost labels distinguish estimates from billed cost.
