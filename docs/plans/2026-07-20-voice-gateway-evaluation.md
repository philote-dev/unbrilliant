# Voice gateway and rubric evaluation

**Date:** 2026-07-20  
**Status:** Gateway batch STT selected for lesson voice input and verified
locally; Realtime unavailable to the current TrueFoundry account; TTS and
deployment blocked

## Scope and safety

This record covers the bounded Task 7 audit and live checks for Poly voice
capabilities and the Stack and Queue teach-back rubric. Live checks used the
local TrueFoundry environment without printing credentials, authorization
headers, request audio, or transcript text. Every operation used synthetic
fixtures, an explicit request bound, and a per-request timeout.

The catalog was used only to discover authorized model IDs. Capability
decisions below come from capability-specific endpoint responses, not model
names.

## Final operational selection

The Stack and Queue learner checkpoint uses gateway-only batch transcription.
Voice mode records a complete browser clip, shows a recording state, switches
to a transcribing state when the learner stops, and sends the completed clip to
`polyTranscribe`. Only the returned non-empty final transcript can be submitted
for teach-back scoring.

The lesson does not request `polyRealtimeSession`, open a relay socket, capture
live PCM, or render an interim transcript. Recording and transcription failures
return the learner to keyboard input with Continue available. An empty
transcript is never auto-submitted.

The generic Firebase session issuer, browser relay client, and Cloud Run relay
remain isolated in source for a future account with verified Realtime access.
They are not called by the current production lesson path.

A follow-up on the same date rechecked the conclusion against the current
TrueFoundry Realtime and Live API documentation, the authorized gateway
catalog, and the authorized provider-integration metadata. The follow-up sent
no microphone data, audio bytes, learner data, or conversation text.

## Live request accounting

- Catalog discovery: 2 HTTP requests, each capped at one request and 15 seconds.
  The response exposed 740 authorized IDs at the time of the run.
- TTS: 8 POST requests, capped at two request shapes across four explicit
  candidates, with a 20 second timeout per request.
- Batch STT: 8 POST requests, capped at two candidate checks, five browser
  recorder format checks, and one browser recording, with a 30 second timeout
  per request.
- Initial Realtime check: 1 WebSocket upgrade attempt, capped at one attempt
  with a 15 second timeout.
- Realtime follow-up: 6 WebSocket upgrade attempts, fixed before execution and
  capped at 8 seconds each. Three targeted the generic Realtime route and three
  targeted the provider-account Live route. No upgrade succeeded, so no
  application message or audio frame reached the gateway.
- Follow-up account discovery: 1 successful authorized gateway catalog request
  returned 217 IDs. Five read-only control-plane requests established the safe
  query shape and retrieved authorized model-type metadata. The first two
  control-plane requests returned HTTP 404 and 400 respectively, followed by
  three HTTP 200 responses. No response body, credential field, authorization
  value, or provider credential was printed.
- Teach-back calibration: 4 development rounds of 16 requests. Each round was
  rejected before execution if its plan exceeded 20 requests, and each request
  had a 12 second timeout.
- Browser keyboard diagnostic: 1 live score request using synthetic Stack text.

No retries were hidden inside these counts.

## Capability evidence

### Batch STT

The following authorized candidates both returned HTTP 200 with non-empty JSON
transcripts from the OpenAI-compatible transcription endpoint:

- `whisper-1`
- `openai-group/whisper-1`

The scoped candidate then passed one synthetic fixture in every format emitted
by the current browser recorder selection logic:

- WebM: 507 ms
- WAV: 673 ms
- Ogg: 487 ms
- MP4: 613 ms
- MPEG: 600 ms

All five responses were HTTP 200, JSON, and non-empty. Transcript text and
request audio are intentionally omitted. The production source default remains
`openai-group/whisper-1`. Both endpoint-verified aliases remain eligible in the
emulator voice catalog.

### TTS

The authorized catalog exposed four exact IDs that were tested:

- `gemini-2.5-flash-preview-tts`
- `gemini-2.5-pro-preview-tts`
- `gemini-group/gemini-2.5-flash-preview-tts`
- `gemini-group/gemini-2.5-pro-preview-tts`

Each candidate was tested once with the repository's current speech request and
once with a minimal request. All eight requests returned HTTP 400 with the
redacted provider category `BadRequestError`. No response returned audio bytes
or an audio content type.

No TTS candidate is verified or selected. `AI_TTS_MODEL` has no source fallback,
the production callable rejects ad hoc model overrides, and TTS fails soft to
the text path.

### Realtime

The original check used the generic route with the historical candidate
`openai-group/gpt-4o-transcribe`. That candidate was absent from the catalog and
the upgrade returned HTTP 404. Current TrueFoundry documentation shows why this
was not a valid availability test by itself:

- The generic route is
  `{GATEWAY_BASE_URL}/v1/realtime?model={catalogModelId}`. Its model value is a
  gateway catalog ID such as `openai-main/realtime-preview`.
- The provider-proxy route has the base
  `wss://{GATEWAY_HOST}/live/{providerAccountName}`. The account path value is
  the display name of an actual OpenAI, Gemini, Vertex, or Azure provider
  account. The provider SDK then connects with the raw upstream Realtime model
  name. The current OpenAI SDK resolves that base to
  `/live/{providerAccountName}/realtime?model={rawModelId}`.
- TrueFoundry's current OpenAI example connects with a Realtime model such as
  `gpt-4o-realtime-preview` and configures `gpt-4o-transcribe` separately as
  input audio transcription. `gpt-4o-transcribe` is not the outer Realtime
  connection model in that example.

The current authorized `GET /api/llm/models` response contained 217 records.
Every record had only `id`, `object`, `created`, and `owned_by`; the response
did not expose endpoint capabilities. Only `openai-group/whisper-1` and
`whisper-1` matched a voice-related shortlist, and name matching was not used
as the capability decision.

The authorized control-plane provider-integration response supplied the
authoritative model types. It contained 157 integrations with these relevant
counts:

- `audio_transcription`: 1, `whisper-1` in the `openai-group` virtual model
- `text_to_speech`: 2
- `realtime`: 0

The only readable provider-account types were `virtual-model` accounts and one
`aws-bedrock` account. There was no readable OpenAI, Gemini, Vertex, Azure
OpenAI, or Azure AI Foundry provider account that could supply the documented
`/live/{providerAccountName}` route. In particular, `openai-group` is
authoritatively typed `virtual-model`; it is not an OpenAI provider-account
name.

The fixed six-probe matrix produced:

- `wss://tfy.promptlens.trilogy.com/api/llm/v1/realtime?model=openai-main%2Frealtime-preview`
  returned HTTP 404. This is the generic documentation example, but its model
  is not authorized on this account.
- `wss://tfy.promptlens.trilogy.com/api/llm/v1/realtime?model=openai-group%2Fgpt-4o-transcribe`
  returned HTTP 404. This is the historical, absent, incorrectly classified
  candidate.
- `wss://tfy.promptlens.trilogy.com/api/llm/v1/realtime?model=openai-group%2Fwhisper-1`
  returned HTTP 404. This authorized model is metadata-typed for batch audio
  transcription, not Realtime, and was used only as a negative control.
- `wss://tfy.promptlens.trilogy.com/live/openai-group?model=gpt-4o-realtime-preview`
  returned HTTP 400. This tests the documented provider-account base directly,
  but `openai-group` is a virtual model account.
- `wss://tfy.promptlens.trilogy.com/live/openai-group/realtime?model=gpt-4o-realtime-preview`
  returned HTTP 400. This is the OpenAI SDK-resolved path for the same invalid
  provider-account type.
- `wss://tfy.promptlens.trilogy.com/live/openai-main/realtime?model=gpt-4o-realtime-preview`
  returned HTTP 400. `openai-main` is the documentation example and is not a
  readable provider account in this TrueFoundry account.

No WebSocket opened. No session update was accepted and no audio was sent.

The earlier 404 therefore combined a wrong or unavailable model selection with
an incomplete route investigation. It did not prove that TrueFoundry lacked
Realtime support. The follow-up does prove that the currently authenticated
account has no authorized integration typed `realtime` and no readable
provider account of a type supported by the documented Live route. Live
transcription is unavailable to this account until one of those resources is
added and shared.

The relay implementation itself remains unchanged. Its existing generic
`/v1/realtime?model=...` URL construction matches TrueFoundry's still-published
generic route. There is no authorized generic Realtime model with which to
demonstrate a code defect. The relay does not currently implement the distinct
provider-account `/live` configuration or its separate outer Realtime and
input-transcription model identities. Adding that path without an authorized
provider account and model would be speculative. The relay remains disabled
and must be retested against the selected route and current session schema
before deployment.

No authorized Realtime candidate is verified or selected.
`AI_REALTIME_MODEL` has no source fallback, no Realtime candidate is present in
the local registry, and session issuance fails closed until an explicit
verified model is configured.

The browser-to-relay and relay-to-gateway handshake is implemented and covered
locally. It now requires the gateway's session acknowledgement before the
browser starts audio capture. That protocol implementation is not evidence that
the current TrueFoundry account has a usable Realtime model.

## Teach-back calibration

The Stack and Queue suite contains 16 reviewed cases spanning full
explanations, analogies, order-only answers, mechanics-only answers,
contradictions, wrong order rules, add-end-only answers, and remove-end-only
answers.

During test-first calibration, three intermediate Mini runs scored 10/16,
12/16, and 11/16 while defects in fixture expectations and deterministic
contradiction handling were isolated. Those runs are development evidence, not
selection evidence. After the scorer contract and guards were finalized,
`openai-group/gpt-5.4-mini` matched 16/16 reviewed decisions with 16/16
parseable responses. Final average provider latency was 737 ms and p95 was
999 ms.

The source defaults remain:

- health: `openai-group/gpt-5.4-nano`
- hint: `aws-bedrock/qwen.qwen3-32b-v1-0`
- score: `openai-group/gpt-5.4-mini`
- probe: `openai-group/gpt-5.4-mini`

These are source assignments, not proof of deployment.

## Local browser verification

The development gallery loaded the Poly AI workbench. Voice candidates were
limited to the two endpoint-verified STT aliases. TTS and Realtime correctly
showed no verified candidates. A synthetic keyboard explanation produced a live
score receipt. The Exchange Inspector had a 420 px scroll boundary, rendered
two proposition cards, and displayed neither authorization data nor a relay
ticket shape.

Batch recording completed through the unscoped verified candidate and returned a
non-empty transcript receipt. The receipt reported 30,972 ms end to end,
including recording time. The automated microphone input was not a controlled
accuracy fixture, so this counts as browser-boundary compatibility only. The
endpoint format matrix above remains the controlled batch STT capability
evidence.

## Automated verification

Commands were run from the named package directory:

- Functions `npm test`: 19 files and 153 tests passed.
- Frontend `npm test`: 107 files and 1,261 tests passed. The existing jsdom
  `scrollTo` and local-storage warnings remained non-failing.
- Relay `npm test`: 3 files and 18 tests passed.
- Post-decision focused Functions voice command: 5 files and 48 tests passed,
  covering the catalog, batch transcription, isolated Realtime session,
  provider configuration, and provider adapter.
- Post-decision focused frontend voice command: 8 files and 51 tests passed,
  covering the checkpoint, Stage integration, browser recorder, callable
  client, isolated Realtime transport, Voice Lab, and Poly Lab.
- Functions focused calibration command
  `npm test -- --run src/poly/score.test.ts src/poly/probe.test.ts
  src/poly/rubrics.test.ts src/poly/skillMap.test.ts
  src/poly/verifier.test.ts src/eval/run.test.ts`: 6 files and 43 tests passed.
- Frontend focused checkpoint command
  `npm test -- --run src/features/poly/teachbackScore.test.ts
  src/lessons/stacksQueues/PolyCheckpoint.test.tsx
  src/lessons/stacksQueues/Stage.checkpoint.test.tsx`: 3 files and 24 tests
  passed.
- `npm run build` passed in the Functions, frontend, and relay packages. The
  frontend retained its non-failing large-chunk warning.
- Frontend `npm run lint` exited successfully with 24 existing warnings and no
  errors. None referenced a Task 7 file.
- `git diff --check` passed.
- `docker build -t unbrilliant-poly-realtime-relay:task7 .` did not run because
  the local Docker daemon socket was unavailable. The relay TypeScript build
  passed.

## Deployment decision

No canary was deployed.

The Firebase project alias is identifiable, but the relay service manifest
still contains required placeholders for region, Artifact Registry repository,
image tag, allowed browser origins, and allowed Realtime models. More
importantly, no authorized Realtime model passed endpoint validation. Deploying
the ticket callable or relay in that state would create a public operational
surface with no verified capability to serve.

The current in-memory replay store rejects duplicate tickets only within one
relay process. `maxScale: 1` prevents cross-instance divergence, but a process
restart clears replay history. A shared atomic replay store is still required
before claiming strict single use across restarts.

No production secret was created, inspected, mutated, rotated, or deleted.
Deployment can proceed only after an authorized Realtime candidate passes the
bounded gateway handshake and audio event test, an exact origin and model
allowlist is approved, an existing relay ticket secret of at least 32 bytes is
confirmed through the protected deployment environment, and the concrete Cloud
Run target is filled in. Strict single-use deployment also requires the shared
replay store above.

## Current gate result

- Batch STT compatibility: met locally, not deployed.
- Production lesson voice selection: batch STT only; no Realtime attempt or
  interim transcript.
- Stack and Queue calibration: met locally at 16/16 for the selected scorer.
- TTS endpoint and playback gate: not met.
- Realtime authorization, handshake, and transcript gate: not met.
- Controlled canary: not run because prerequisites are incomplete.
- Obsolete deployed direct-key retirement: not verified and not claimed.

