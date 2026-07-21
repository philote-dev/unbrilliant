# Model Provider Gateway Migration Design

**Date:** 2026-07-16
**Status:** Text and batch STT selected in source; TTS, Realtime, and deployment
blocked by endpoint evidence
**Current target:** TrueFoundry AI Gateway
**Architectural constraint:** Keep provider selection reversible

## Summary

Willow's optional Poly source routes text generation, batch transcription, and
the TTS callable through a provider-neutral seam configured for the TrueFoundry
AI Gateway.
Health uses `openai-group/gpt-5.4-nano`, hints use
`aws-bedrock/qwen.qwen3-32b-v1-0`, and teach-back scoring and probes use
`openai-group/gpt-5.4-mini`. Batch STT is configured for
`openai-group/whisper-1` and has passed WebM, WAV, Ogg, MP4, and MPEG endpoint
checks.

TTS uses the generic gateway seam without a selected production model. Realtime
uses a provider-neutral Firebase session issuer and server-side Cloud Run
WebSocket relay, so no provider master credential reaches the browser. Feature
code depends on the `Completer`, `Speaker`, `Transcriber`, and
`RealtimeSessionIssuer` capability interfaces rather than concrete providers.
No Realtime model is selected.

Seven text candidates have the original bounded measurements. A later
teach-back calibration added explicit correct, incomplete, contradictory, and
wrong Stack and Queue explanations. Mini cleared all 16 targeted cases, while
Qwen retained the strongest bounded hint evidence. Historical billed cost is
unavailable and informational, not a repository-enforced selection gate.

## Goals

- Make the existing Poly features work with the models already exposed by the
  TrueFoundry gateway.
- Keep feature and callable code independent of a specific provider.
- Make switching between the gateway, a direct API, or a future provider a
  localized configuration and provider-seam change.
- Assign models by feature capability and measured fitness.
- Prefer the cheapest and fastest model that clears each feature's quality bar.
- Preserve all current fail-soft behavior and deterministic lesson fallbacks.
- Remove unnecessary copies of direct provider credentials.
- Keep documentation synchronized with verified capabilities and deployed model
  assignments throughout the migration.

## Non-goals

- Building a generic plugin framework or provider marketplace.
- Creating TrueFoundry virtual models or routing rules. The project can currently
  consume only the existing gateway model catalog.
- Changing Poly prompts, rubrics, lesson behavior, browser callable contracts, or
  deterministic lesson logic as part of the provider migration.
- Deploying live Realtime transcription before an authorized candidate passes
  the gateway handshake and audio event gate.
- Rewriting historical planning documents to pretend they were provider-neutral.

## Current integration inventory

### Text generation

The following Firebase callable functions use the configured gateway through
`modelProvider.ts`, `modelConfig.ts`, and
`client.chat.completions.create`:

- `polyHealthCheck`
- `polyHint`
- `polyScore`
- `polyProbe`

The calibrated gateway defaults are:

- health: `openai-group/gpt-5.4-nano`
- hint: `aws-bedrock/qwen.qwen3-32b-v1-0`
- score: `openai-group/gpt-5.4-mini`
- probe: `openai-group/gpt-5.4-mini`

`AI_TEXT_MODEL` can still override every role. Optional
`AI_HINT_MODEL`, `AI_SCORE_MODEL`, and `AI_PROBE_MODEL` values override one
role. A direct OpenAI provider falls back to its directly available Nano model
unless explicitly configured. The former `openai.ts` and `openaiConfig.ts`
source names no longer exist.

### Text-to-speech

`polySpeak` binds `AI_API_KEY` and uses `resolveProviderSettings` with TTS
metadata. Its generic `Speaker` contract returns audio bytes and the
provider-reported MIME type. `AI_TTS_MODEL` has no fallback default because the
catalog has no currently verified gateway candidate.

### Batch speech-to-text

`polyTranscribe` uses `AI_API_KEY`, the configured gateway provider, and
`AI_STT_MODEL=openai-group/whisper-1` through
`audio.transcriptions.create`. Both scoped and unscoped Whisper IDs passed the
endpoint with WebM. The selected scoped ID also passed WAV, Ogg, MP4, and MPEG.
No production deployment occurred.

### Live speech-to-text

`polyRealtimeSession` issues an authenticated browser a short-lived,
origin-bound relay ticket. The browser opens the configured Cloud Run WebSocket,
the relay validates the ticket and allowlists, and only the relay opens the
TrueFoundry Realtime connection with `AI_API_KEY`. Audio capture waits for the
gateway session acknowledgement. Replay is rejected within one relay process;
strict rejection across restarts requires a shared atomic store. No Realtime
model has passed the live gate, so the source default is null and session
issuance fails closed.

### Existing capability boundaries

The code already defines four useful interfaces:

- `Completer`
- `Speaker`
- `Transcriber`
- `RealtimeSessionIssuer`

These interfaces are the migration boundary. The migration will preserve their
intent instead of introducing a class hierarchy or general plugin system.

## Credential inventory

All credential values are intentionally redacted.

- `~/.config/truefoundry/gateway.env` contains one TrueFoundry token mirrored under
  the environment names needed by OpenAI-shaped, Anthropic-shaped, and generic
  gateway clients. It also contains the gateway base URLs. This file is outside
  the repository and Dropbox.
- Local ignored environment files may still contain historical direct-provider
  credentials. Their values were not printed or changed during this audit.
- Current source declares `AI_API_KEY` and `RELAY_TICKET_SECRET` as separate
  server-side secrets. Their deployed values were not retrieved during this
  audit.
- The Firebase web API key is public application configuration. It is not a model
  provider secret and is outside this migration.
- A current tracked-tree and git-history prefix scan found no committed private
  OpenAI, TrueFoundry, or Anthropic key literals.

Any obsolete deployed direct-provider key must be rotated and retired only
after its owning environment and rollback needs are confirmed. Local ignored
files must not be treated as proof of deployed state.

## Live TrueFoundry catalog

The authenticated `/models` endpoint returned 220 model IDs on 2026-07-16:

- 96 under `aws-bedrock`
- 15 under `bedrock-oss-group`
- 9 under `claude-group`
- 3 under `cost-optimizer`
- 8 under `gemini-group`
- 22 under `openai-group`
- 2 under `perplexity-group`
- 5 under `xai-group`
- 60 unscoped model IDs

The 2026-07-20 Task 7 preflight queried the authenticated catalog again and
received 740 authorized IDs. Both Whisper aliases and all four tested TTS aliases
were present. No Realtime-capable ID was identified, and the historical
configured Realtime candidate was absent.

The 2026-07-20 Realtime follow-up queried the current account again. The
gateway catalog then returned 217 IDs, while the authorized control-plane
response returned 157 model integrations. Unlike the gateway catalog, the
control-plane response included authoritative `model_types`. It contained one
`audio_transcription` integration, two `text_to_speech` integrations, and no
`realtime` integration. Its readable accounts were virtual-model groups plus
AWS Bedrock, with no OpenAI, Gemini, Vertex, Azure OpenAI, or Azure AI Foundry
provider account available for TrueFoundry's documented `/live` route.

Catalog presence proves discoverability, not compatibility with every endpoint.
Each selected model must pass a capability-specific smoke test before assignment.

## Measured capability status

These labels describe evidence gathered locally. No production deployment was
performed as part of Task 7.

- **Text gateway path: smoke-tested.** A live baseline request through
  `openai-group/gpt-5.4-nano` succeeded with a non-empty response in 894 ms.
  Seven catalog-present candidates then completed the bounded evaluation. Qwen
  was the only candidate to clear every original cross-feature numerical gate.
  The final 16-case teach-back calibration found Mini at 16/16 after requiring
  explicit independent evidence and applying deterministic contradiction
  guards. Earlier 12-case runs found Nano at 10/12 and Qwen at 9/12. Source
  defaults therefore assign Qwen to hints and Mini to scoring and probes.
  Deployment remains a separate owner-controlled step.
- **Batch STT gateway path: format-verified, not deployed.** Both authorized
  Whisper IDs returned non-empty transcripts from WebM. The selected scoped ID
  then returned non-empty transcripts for WebM, WAV, Ogg, MP4, and MPEG
  synthetic fixtures. It is selected in source but not deployed.
- **TTS: generic gateway path with no selected candidate.** Four authorized
  scoped and unscoped Gemini TTS IDs were each tested with the current and
  minimal speech body. All eight endpoint requests returned HTTP 400 with the
  redacted class `BadRequestError`. None produced evidence for
  non-empty output, actual audio format, accepted voice controls, accepted
  instructions, or playback. `polySpeak` uses the generic secret and refuses to
  synthesize until an explicitly configured model clears those gates.
- **Realtime: relay implemented, account capability unavailable, no selected
  candidate.** The original historical candidate was absent and returned HTTP
  404 on the generic route. The follow-up established that this candidate also
  used a transcription model where current TrueFoundry OpenAI Live
  documentation requires a separate outer Realtime model. Six no-audio probes
  returned HTTP 404 for the generic route and HTTP 400 for the
  provider-account route. More decisively, current authorized metadata exposed
  no `realtime` integration and no supported Live provider-account type. The
  source default is null and the feature fails soft through batch STT to
  keyboard input.

The aggregate text evidence and run IDs are recorded in
[`2026-07-16-model-provider-evaluation.md`](../2026-07-16-model-provider-evaluation.md).
The bounded voice evidence and deployment blockers are recorded in
[`2026-07-20-voice-gateway-evaluation.md`](../2026-07-20-voice-gateway-evaluation.md).

## Provider-neutral design

### Public seam

The application-level model system uses neutral names in two focused modules:

- `modelProvider.ts` owns the capability contracts and provider construction.
- `modelConfig.ts` owns provider, endpoint, credential, model, and voice
  resolution.

Callables import only provider-neutral names. Feature modules must not import
provider SDKs or mention TrueFoundry, OpenAI, or concrete model IDs.

No public type or top-level system will be named after OpenAI or TrueFoundry.
Implementation-specific names are acceptable only inside the provider seam when
they accurately describe a protocol.

### Provider construction

The provider seam configures the existing SDK with:

- a server-side API key
- a configurable base URL
- a configured model ID for the requested role
- optional gateway request metadata

The current TrueFoundry target supports the OpenAI-shaped text and batch STT
surfaces used here. Audio capability is endpoint- and format-specific. TTS
remains disabled without a verified model, while gateway STT passed the browser
format matrix. Realtime protocol translation is contained inside the relay. A
later provider with a different wire format requires a contained translation
inside the provider seam for the capability it implements. Poly callables and
browser code remain unchanged.

### Configuration

The current source configuration is:

- `AI_PROVIDER`
- `AI_BASE_URL`
- `AI_API_KEY` as a Firebase secret
- `AI_TEXT_MODEL`
- optional `AI_HINT_MODEL`
- optional `AI_SCORE_MODEL`
- optional `AI_PROBE_MODEL`
- `AI_TTS_MODEL`
- `AI_STT_MODEL`
- `AI_TTS_VOICE`
- optional `AI_REALTIME_MODEL`
- `REALTIME_RELAY_URL`
- `RELAY_TICKET_SECRET` as a Firebase and Cloud Run secret
- relay `RELAY_ALLOWED_ORIGINS` and `RELAY_ALLOWED_MODELS`
- relay `AI_BASE_URL` and `AI_API_KEY`

`AI_TEXT_MODEL` supplies the initial baseline. Feature-specific text settings fall
back to it. Overrides are added only for roles where evaluation demonstrates a
meaningful improvement.

The base URL, provider ID, and model IDs are ordinary environment configuration.
Only credentials use secret storage.

### Target data flow

Configured text and batch STT source paths:

```text
Browser feature
  -> existing Firebase callable
  -> neutral capability interface
  -> configured model provider
  -> TrueFoundry gateway
  -> configured baseline model
```

Current TTS gateway path and Realtime relay path:

```text
Browser -> polySpeak -> AI_API_KEY -> configured provider speech endpoint
Browser microphone -> polyRealtimeSession -> signed origin-bound relay ticket
  -> Cloud Run relay with AI_API_KEY -> TrueFoundry Realtime WebSocket
```

The browser keeps a seven-callable boundary. `polyRealtimeSession` replaces the
former direct-provider token callable; the other callable names and response
shapes remain stable.

## Measured feature-to-model states

These are measured source selections and explicit disabled states. They do not
prove deployment.

Qwen retains the strongest bounded hint evidence. Mini passed the final 16-case
Stack and Queue calibration and remains selected for scoring and probes. Nano
remains the health default. Historical billed cost remains unavailable.

### Health check

- Initial candidate: `openai-group/gpt-5.4-nano`
- Purpose: verify the same gateway and baseline text path used by Poly.
- Acceptance: successful response, correct model attribution, and no credential
  or prompt leakage.

### Tutoring hints

- Initial candidate: `openai-group/gpt-5.4-nano`
- Primary comparison candidates:
  - `gemini-group/gemini-3.5-flash`
  - `claude-group/claude-haiku-4-5`
  - `bedrock-oss-group/deepseek-v3.2`
  - `aws-bedrock/qwen.qwen3-32b-v1-0`
  - `aws-bedrock/mistral.ministral-3-3b-instruct`
- Acceptance:
  - no answer giveaway on every safety fixture
  - at least 95 percent format and usefulness pass rate
  - p95 provider latency at or below 2.5 seconds for the fixture set
  - company-side cost may inform owner review when available

### Teach-back scoring

- Initial candidate: `openai-group/gpt-5.4-nano`
- Likely stronger comparison: `openai-group/gpt-5.4-mini`
- Additional comparison candidates:
  - `gemini-group/gemini-3.5-flash`
  - `claude-group/claude-haiku-4-5`
  - `bedrock-oss-group/deepseek-v3.2`
- Acceptance:
  - at least 99 percent parseable and normalizable responses
  - at least 95 percent agreement with reviewed fixture verdicts
  - stable weakest-proposition selection
  - p95 provider latency at or below 3 seconds
  - company-side cost may inform owner review when available

Scoring is the first role that may receive a model override if the baseline nano
model is not reliable enough.

### Follow-up probes

- Initial candidate: `openai-group/gpt-5.4-nano`
- Comparison candidates match the hint pool.
- Acceptance:
  - one concise question
  - no direct disclosure of the missing proposition
  - grounded in the learner's supplied wording
  - at least 95 percent fixture pass rate
  - p95 provider latency at or below 2.5 seconds

### Batch transcription

- Initial candidate: `openai-group/whisper-1`
- Reason: TrueFoundry documents this model with the OpenAI-compatible audio
  transcription endpoint.
- Acceptance:
  - supports the formats emitted by the browser recorder
  - at most 10 percent word error rate on clean project fixtures
  - at most 20 percent word error rate on noisy project fixtures
  - no material latency regression from the current fallback path

### Text-to-speech

- Initial compatibility candidate:
  `gemini-group/gemini-2.5-flash-preview-tts`
- Higher-quality comparison:
  `gemini-group/gemini-2.5-pro-preview-tts`
- Required compatibility checks:
  - callable endpoint and request shape
  - accepted voice or speaker controls
  - support or replacement for the current `instructions` behavior
  - binary audio response handling
  - output mime and browser playback
  - latency for Poly's short utterances

The catalog listing alone does not prove that these models accept the current
`audio.speech` call. Task 7 tested the scoped and unscoped aliases of both listed
models with current and minimal request bodies. All eight requests returned HTTP
400 before audio was returned, so format and browser playback could not be
tested. Voice and `instructions` acceptance also remain unestablished.

No direct provider fallback remains in source. No gateway TTS model or protocol
adapter is selected, `AI_TTS_MODEL` has no fallback, and the feature fails soft
to text. The repository owner must approve a future candidate only after all TTS
compatibility and quality checks above pass.

### Live Realtime transcription

- Current source default: none
- Gateway exit criteria:
  - equivalent short-lived browser authorization
  - no gateway master credential in the browser
  - compatible streaming transcript events or a contained event adapter
  - acceptable connection reliability and latency
  - demonstrated browser WebRTC or approved server-relay path

Current status: the server-side relay and short-lived ticket path are
implemented, locally tested, and not deployed. Current authorized
provider-integration metadata contains no `realtime` model type and exposes no
OpenAI, Gemini, Vertex, Azure OpenAI, or Azure AI Foundry provider account for
the documented Live route. The historical configured candidate was absent and
used a transcription model in the outer Realtime model position. Follow-up
probes returned HTTP 404 on the generic route and HTTP 400 on the
provider-account route before any WebSocket opened. No Realtime candidate
remains in the capability registry, and `AI_REALTIME_MODEL` has no fallback.
The relay and session code stay isolated for future verified access.

The selected Stack and Queue lesson path does not attempt a Realtime connection.
It records a complete browser clip, calls gateway-backed `polyTranscribe` after
the learner stops, and displays only the returned final transcript. Recording
or transcription failure falls back to keyboard input and Continue without
submitting empty text.

## Experimental evaluation harness

### Purpose

The harness compares existing gateway models against Willow's real capability
requirements. It is an opt-in development tool, not a production traffic router.

### Inputs

- Reviewed hint fixtures, including known giveaway cases
- Reviewed score fixtures with expected proposition verdicts
- Probe fixtures with expected safety and format properties
- Short synthetic Poly speech lines for TTS
- Clean and noisy recorded speech fixtures for STT

No production learner text will be used.

### Candidate configuration

Each run accepts an explicit candidate list by capability. The initial text pool
includes Nano, Mini, Gemini Flash, Claude Haiku, DeepSeek V3.2, Qwen 3 32B, and
Ministral 3B. Additional inexpensive models from the live catalog may be added
after a basic chat-completion smoke test.

Reasoning-heavy models such as DeepSeek R1 may be included as controls, but they
are not preferred for latency-sensitive hints or probes.

### Execution

- Use deterministic settings where the provider supports them.
- Run each text fixture three times per candidate to expose instability.
- Limit concurrency to avoid accidental rate spikes.
- Treat the request-count cap as the binding repository safety mechanism. Refuse
  a worst-case plan above the cap before model construction, and check the cap
  before every underlying completion, including retries.
- Retain `--max-cost-usd` only as a backward-compatible informational review
  threshold. Monetary cost is not guaranteed or enforced by this repository when
  company-side TrueFoundry data is unavailable.
- Apply a per-request timeout.
- Tag each request with string-valued `x-tfy-metadata` fields for feature,
  candidate, experiment run, and fixture.
- Enable strict OpenAI compatibility for gateway requests where supported.
- Record retries separately rather than hiding them in aggregate latency.

Historical evidence caveat: the seven completed 2026-07-16 batches enforced the
request cap. Actual spend remains unavailable, and no sub-10 USD compliance claim
is made.

### Outputs

The evaluation report records:

- candidate model ID
- provider and endpoint mode
- feature role
- fixture identifier
- validation results
- provider latency and total latency
- retry count
- token usage when returned
- estimated or reported cost when available
- redacted error category

The completed seven runs did not capture token usage even though a later schema
probe confirmed numeric token fields in successful gateway responses. The
production `Completer` remains unchanged, so repository reports keep token and
cost fields null. Company-side metrics may be reviewed separately when available.

Reports must not contain credentials, authorization headers, production learner
data, or raw ephemeral tokens.

### Selection rule

For each capability, discard candidates that fail safety, protocol, or quality
thresholds. Among the remaining candidates, choose by:

1. required safety and quality
2. lowest p95 latency
3. simplest protocol and operational behavior
4. company-side cost, when available

A feature receives its own model override only when it materially outperforms the
baseline on this rule.

## Migration phases

### Phase 1: Credential separation

- Source now declares the generic gateway secret used by text, batch STT, TTS,
  and the server-side Realtime relay.
- Source declares a separate relay ticket signing secret shared only by the
  Firebase issuer and relay.
- Keep `~/.config/truefoundry/gateway.env` as the local source of truth for the
  gateway credential.
- Local legacy direct-provider key cleanup and deployed secret verification
  remain incomplete.
- Update ignored emulator secret handling without committing a credential.
- Confirm secret bindings per callable.

### Phase 2: Neutral provider seam

- Neutral provider construction and model configuration are implemented in
  `modelProvider.ts` and `modelConfig.ts`.
- Base URL, provider selection, baseline, and optional role-specific resolution
  are implemented.
- Capability contracts and callable response shapes remain unchanged.
- Unit tests cover the neutral seam.

### Phase 3: Gateway compatibility smoke

- Text completion was smoke-tested successfully with the initial baseline.
- Both authorized Whisper aliases returned non-empty WebM transcripts. The
  selected scoped ID then passed WebM, WAV, Ogg, MP4, and MPEG.
- Four authorized TTS aliases were probed with current and minimal request
  bodies. All eight requests returned HTTP 400 without audio, so TTS remains
  disabled without a selected model.
- Verify request metadata, strict compatibility, timeouts, and safe error logs.

### Phase 4: Feature evaluation

- The opt-in fixture runner is built.
- All seven catalog-present candidates completed three repetitions within their
  request caps. The monetary review threshold was informational.
- Request count remains the binding local safety mechanism. Monetary cost is
  informational when company-side data is available.
- Aggregate evidence is reviewed. Source assignments are recorded for health,
  hints, scoring, probes, and batch STT.

### Phase 5: Supported-path cutover

- Health, hints, scoring, probes, TTS, and batch STT use the neutral gateway
  seam in source.
- TTS stays disabled until its separate compatibility and quality gates pass.
- PolyLab exposes development-only voice and exchange diagnostics.
- No canary was deployed because relay target placeholders remain and no
  authorized Realtime candidate passed.

### Phase 6: Realtime evaluation

- The short-lived ticket issuer, Cloud Run relay, and browser fallback ladder are
  implemented and locally tested.
- The original generic-route test returned HTTP 404 with an absent candidate in
  the wrong model role. A six-probe follow-up compared both documented route
  families without audio; no WebSocket opened.
- Authorized provider-integration metadata contains zero `realtime` models and
  no provider account of a type supported by the documented Live route.
- Keep the source default null and do not deploy until every Realtime exit
  criterion passes.

### Phase 7: Cleanup

- Rotate and retire obsolete deployed direct-provider keys only after their
  owning environments are confirmed.
- Obsolete OpenAI-specific voice source configuration has been removed.
- Update current architecture and operator documentation.
- Mark temporary exceptions with owners and removal criteria.

## Error handling and observability

- Preserve current fail-soft behavior for hints, scoring, probes, TTS, STT, and
  Realtime.
- Keep deterministic lesson progression independent of model availability.
- Validate required provider, base URL, secret, and model settings before sending
  a request.
- Classify configuration, authentication, rate-limit, timeout, protocol, and
  provider errors separately.
- Log feature, provider mode, model ID, status, latency, and retry count.
- Do not log prompts, learner explanations, audio, credentials, authorization
  headers, or ephemeral tokens.
- Use TrueFoundry metadata for experiment and feature filtering.
- Do not silently switch providers in production. A provider change is an
  explicit configuration or deployment action.

## Testing strategy

### Unit tests

- Configuration defaults and feature-specific overrides
- Provider and base URL selection
- Secret separation between the gateway credential and relay ticket signer
- Existing `Completer`, `Speaker`, `Transcriber`, and `RealtimeSessionIssuer`
  contracts
- Gateway request headers and metadata
- TTS response and mime handling
- Redacted error behavior

### Existing regression suites

The current health, hint, score, probe, speech, transcription, Realtime session,
relay protocol, client callable, voice, and checkpoint tests remain the
regression base. Pure rubric, verifier, diagnose, and teach-back merge logic
remain independently covered.

### Live tests

Live gateway tests are opt-in. They run locally or in a protected environment
with explicit credentials and strict request caps. Ordinary pull-request CI must
not make paid model calls.

### Human verification

PolyLab remains the review surface for:

- hint usefulness and answer safety
- score and probe behavior
- speech voice and pacing
- transcription quality
- fail-soft behavior
- displayed provider and model diagnostics in development

## Rollback

For gateway-compatible direct APIs, rollback changes provider configuration,
base URL, credential binding, and model IDs at the neutral seam. Feature code
does not change.

For a provider with a different protocol, rollback selects or restores the
provider-specific implementation inside the seam. The capability contracts and
callable interfaces remain stable.

An old direct-provider key is not a rollback mechanism. A rollback that needs a
direct provider must use an intentionally issued server-side credential after an
owner approves that operational change.

## Documentation protocol

Documentation updates are part of each migration gate, not final cleanup.

- This design spec records approved decisions, verified capability results, model
  selections, and temporary exceptions while the migration is active.
- The implementation plan records ordered work and verification commands.
- A committed evaluation report records candidate results and the selected
  feature-to-model assignments without secrets or learner data.
- `docs/architecture.md` is updated when a capability is deployed through the
  gateway and whenever a disabled or exceptional path changes.
- Local setup documentation is updated when credential names or emulator startup
  steps change.
- PolyLab guidance is updated when model diagnostics or live verification steps
  change.
- Historical plans remain historical. Add a short supersession note only where
  old credential instructions would otherwise cause unsafe or incorrect setup.
- Every documentation update must state whether a capability is proposed,
  smoke-tested, selected, deployed, or safely disabled.

## Risks and mitigations

### Catalog does not imply endpoint compatibility

Mitigation: every model must pass a capability smoke test before evaluation or
assignment.

### Model behavior changes scoring or safety

Mitigation: use reviewed fixtures, repeated runs, strict validation, and the
existing giveaway verifier. Keep deterministic lesson behavior non-gating.

### TTS APIs vary more than text APIs

Mitigation: preserve the `Speaker` seam, test protocol details first, and leave
the capability disabled when no gateway model fits.

### Realtime browser security may not map to the gateway

Mitigation: keep provider credentials in the server-side relay, issue
short-lived origin-bound tickets, enforce origin and model allowlists, and leave
the source default null until a live candidate passes.

### Fail-soft behavior can hide migration failures

Mitigation: add provider and model diagnostics, live health checks, an opt-in
integration suite, and canary monitoring before credential retirement.

### Experiments can create uncontrolled spend

Mitigation: require explicit candidate lists, strict request caps, bounded
repetitions, concurrency limits, and timeouts. Review company-side cost when it is
available.

### A generic abstraction can grow beyond the need

Mitigation: retain four capability interfaces and two focused provider modules.
Do not add plugin registration, dynamic discovery, or universal provider option
schemas without a concrete provider requirement.

## Acceptance criteria

Current completion status: bounded local evidence is complete for the tested
catalog, text rubric, TTS, batch STT, and historical Realtime candidate. Text
roles and batch STT are selected in source. TTS and Realtime remain unselected,
and no deployment occurred.

The migration is complete only when:

- Every model-backed feature has a documented current provider and model.
- Text features pass their quality, safety, and latency gates through the gateway.
- Batch STT passes its compatibility and transcript-quality gates through the
  gateway.
- TTS is verified through the gateway or safely disabled with concrete exit
  criteria.
- Realtime is verified through the gateway relay or safely disabled with
  concrete exit criteria.
- Feature code and browser callable interfaces remain provider-neutral.
- Direct provider rollback is localized to configuration and the provider seam.
- No private model key exists in root `.env` or tracked files.
- Obsolete deployed direct keys are rotated and retired after their owning
  environment is confirmed.
- Current architecture, setup, model assignment, and evaluation documentation
  match the deployed system.

## Documentation sources

- TrueFoundry AI Gateway quick start:
  <https://www.truefoundry.com/docs/ai-gateway/quick-start>
- TrueFoundry authentication:
  <https://www.truefoundry.com/docs/ai-gateway/authentication>
- TrueFoundry chat completions:
  <https://www.truefoundry.com/docs/ai-gateway/chat-completions-overview>
- TrueFoundry audio transcription:
  <https://www.truefoundry.com/docs/ai-gateway/audio-transcription>
- TrueFoundry text-to-speech:
  <https://www.truefoundry.com/docs/ai-gateway/text-to-speech>
- TrueFoundry Realtime API:
  <https://www.truefoundry.com/docs/ai-gateway/realtime-api>
- TrueFoundry custom metadata:
  <https://www.truefoundry.com/docs/ai-gateway/log-custom-metadata>
- TrueFoundry virtual models and load balancing were reviewed for context but are
  outside the current implementation scope.
