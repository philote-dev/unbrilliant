# Model Provider Gateway Migration Design

**Date:** 2026-07-16
**Status:** Evidence collection incomplete and blocked
**Current target:** TrueFoundry AI Gateway
**Architectural constraint:** Keep provider selection reversible

## Summary

Willow's optional Poly source routes text generation and batch transcription
through a provider-neutral seam configured for the TrueFoundry AI Gateway. Text
uses the unchanged `openai-group/gpt-5.4-nano` baseline. Batch STT is configured
for `openai-group/whisper-1`, but supported-format compatibility remains pending.

TTS and Realtime remain separate direct OpenAI exceptions with dedicated secrets.
Feature code depends on the `Completer`, `Speaker`, `Transcriber`, and
`RealtimeTokenMinter` capability interfaces rather than concrete providers.

Seven text candidates have automated measurements. Qwen is the only automated
numerical passer, but no model is selected because owner quality review and
verified billed-cost evidence remain unavailable. Evidence collection is blocked
until an operator supplies the explicit TrueFoundry control-plane metrics URL and
the supported-format STT smoke can run behind the enforced cost gate.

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
- Moving live Realtime transcription before gateway parity is demonstrated.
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

The default source assignment is
`AI_TEXT_MODEL=openai-group/gpt-5.4-nano`. Optional role-specific configuration
falls back to that baseline. The former `openai.ts` and `openaiConfig.ts` source
names no longer exist.

### Text-to-speech

`polySpeak` remains direct and uses `gpt-4o-mini-tts`, voice `alloy`, the
dedicated `OPENAI_TTS_API_KEY`, and OpenAI's
`audio.speech.create` endpoint. It requests mp3 output and may send a
provider-specific `instructions` field.

### Batch speech-to-text

`polyTranscribe` uses `AI_API_KEY`, the configured gateway provider, and
`AI_STT_MODEL=openai-group/whisper-1` through
`audio.transcriptions.create`. The source path is configured, but a
supported-format live smoke has not passed.

### Live speech-to-text

`polyRealtimeToken` uses the direct OpenAI
`/v1/realtime/client_secrets` endpoint with `gpt-4o-transcribe`. The browser then
posts WebRTC SDP directly to `/v1/realtime/calls` with the short-lived token and
consumes OpenAI-specific transcription events.

This is the only browser-to-provider path. The dedicated
`OPENAI_REALTIME_API_KEY` remains in Firebase Functions.

### Existing capability boundaries

The code already defines four useful interfaces:

- `Completer`
- `Speaker`
- `Transcriber`
- `RealtimeTokenMinter`

These interfaces are the migration boundary. The migration will preserve their
intent instead of introducing a class hierarchy or general plugin system.

## Credential inventory

All credential values are intentionally redacted.

- `~/.config/truefoundry/gateway.env` contains one TrueFoundry token mirrored under
  the environment names needed by OpenAI-shaped, Anthropic-shaped, and generic
  gateway clients. It also contains the gateway base URLs. This file is outside
  the repository and Dropbox.
- The repository root `.env` contains a direct OpenAI private key and public
  Firebase web configuration.
- `functions/.secret.local` contains the same direct OpenAI private key as the
  root `.env`.
- Current source declares `AI_API_KEY`, `OPENAI_TTS_API_KEY`, and
  `OPENAI_REALTIME_API_KEY` as separate Firebase secrets. Their deployed values
  were not retrieved during this audit.
- The Firebase web API key is public application configuration. It is not a model
  provider secret and is outside this migration.
- A current tracked-tree and git-history prefix scan found no committed private
  OpenAI, TrueFoundry, or Anthropic key literals.

The direct OpenAI key must be rotated after supported paths cut over. Root `.env`
must return to public browser configuration only. The temporary Realtime path
must use a dedicated direct OpenAI secret rather than reusing the retired general
key.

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

Catalog presence proves discoverability, not compatibility with every endpoint.
Each selected model must pass a capability-specific smoke test before assignment.

The Task 7 preflight queried the authenticated catalog again before paid calls.
All approved text, STT, and TTS candidate IDs were present. No listed candidate
was skipped for catalog unavailability.

## Measured capability status

These labels describe evidence gathered locally. No production deployment was
performed as part of Task 7.

- **Text gateway path: smoke-tested.** A live baseline request through
  `openai-group/gpt-5.4-nano` succeeded with a non-empty response in 894 ms.
  Seven catalog-present candidates then completed the bounded evaluation. Qwen
  was the only candidate to clear every automated numerical gate, but no model is
  selected because owner quality review and billed-cost metrics remain
  unavailable. The configured `AI_TEXT_MODEL` baseline remains
  `openai-group/gpt-5.4-nano`, with no role override.
- **Batch STT gateway path: pending supported-format smoke.** The original command
  failed locally with `ENOENT` because `npm --prefix functions` changed the
  working directory while the argument still began with
  `functions/.eval-results/`. It did not reach the gateway. A protected
  corrected-path AIFF-C diagnostic reached the transcription endpoint and
  returned redacted HTTP 400, code `400`, type `invalid_request_error`, because
  AIFF is unsupported. This does not establish failure for the browser-supported
  WAV, WebM, Ogg, MP4, or MP3 formats. STT is not selected or deployed.
- **TTS: retained as direct exception.** Both catalog-present Gemini TTS
  candidates failed the current OpenAI-shaped speech endpoint request with the
  redacted class `BadRequestError`. Neither produced evidence for non-empty
  output, actual audio format, accepted voice controls, accepted instructions,
  or playback. Poly retains direct OpenAI `gpt-4o-mini-tts` with its dedicated
  secret.
- **Realtime: retained as direct exception.** The browser WebRTC flow continues
  to use direct OpenAI `gpt-4o-transcribe` with a dedicated short-lived-token
  secret. This task did not evaluate or change Realtime.

The aggregate evaluation evidence and run IDs are recorded in
[`2026-07-16-model-provider-evaluation.md`](../2026-07-16-model-provider-evaluation.md).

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

TrueFoundry and direct OpenAI support the current OpenAI-shaped text surface.
Audio capability is endpoint- and format-specific: TTS remains direct, and
gateway STT still requires a supported-format smoke. A later provider with a
different wire format requires a contained translation inside `modelProvider.ts`
for the capability it implements. Poly callables and browser code remain
unchanged.

### Configuration

The current source configuration is:

- `AI_PROVIDER`
- `AI_BASE_URL`
- `AI_METRICS_URL`, the explicit non-secret full control-plane metrics endpoint
- `AI_API_KEY` as a Firebase secret
- `AI_TEXT_MODEL`
- optional `AI_HINT_MODEL`
- optional `AI_SCORE_MODEL`
- optional `AI_PROBE_MODEL`
- `AI_TTS_MODEL`
- `AI_STT_MODEL`
- `AI_TTS_VOICE`
- temporary `OPENAI_TTS_API_KEY` as a Firebase secret
- temporary `OPENAI_REALTIME_API_KEY` as a Firebase secret
- temporary `OPENAI_REALTIME_MODEL`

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

Direct TTS and Realtime exceptions:

```text
Browser -> polySpeak -> dedicated direct TTS secret -> OpenAI speech endpoint
Browser microphone -> polyRealtimeToken -> dedicated direct Realtime secret
  -> short-lived browser token -> direct OpenAI WebRTC session
```

The seven browser callable names and response shapes do not change.

## Measured feature-to-model states

These are measured or configured states, not model selections.

Qwen was the only candidate to clear all automated numerical gates. Nano remains
the unchanged source baseline. Neither is selected because historical billed cost
is unverifiable and owner quality review is pending.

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
  - lowest measured cost among candidates that clear quality and latency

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
  - lowest measured cost among candidates that clear the other thresholds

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
`audio.speech` call. If no gateway candidate passes, TTS remains temporarily
direct through the neutral `Speaker` seam. The migration will not add a broad
translation layer until a concrete provider protocol requires it.

Task 7 decision: retain the direct exception. Both candidates failed endpoint
compatibility before audio was returned, so format and browser playback could not
be tested. Voice and `instructions` acceptance also remain unestablished. No
gateway TTS model or protocol adapter is selected.

Temporary-exception owner: repository owner. Removal is gated by the TTS
compatibility and quality checks above.

### Live Realtime transcription

- Temporary model: direct OpenAI `gpt-4o-transcribe`
- Gateway exit criteria:
  - equivalent short-lived browser authorization
  - no gateway master credential in the browser
  - compatible streaming transcript events or a contained event adapter
  - acceptable connection reliability and latency
  - demonstrated browser WebRTC or approved server-relay path

Temporary-exception owner: repository owner. Removal is gated by every Realtime
exit criterion above.

Current status: retained as direct exception. Task 7 did not change this path.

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
- Require an explicit `AI_METRICS_URL` pointing to the full TrueFoundry
  control-plane metrics query endpoint. Never derive it from `AI_BASE_URL`.
- Query cumulative campaign metrics before model construction. Fail closed on
  missing configuration, authentication or endpoint failure, malformed values,
  or unavailable metrics.
- Reconcile remote campaign request count, input tokens, output tokens, and
  `costInUSD` after each fixture attempt before another paid call. Poll only for
  a bounded interval when ingestion lags.
- Stop before the next fixture when cumulative campaign cost reaches the
  `--max-cost-usd` cap. Prior one-model invocations with the same campaign count
  toward the cap.
- Apply a request-count cap and a per-request timeout.
- Tag each request with string-valued `x-tfy-metadata` fields for campaign,
  feature, candidate, experiment run, and fixture.
- Enable strict OpenAI compatibility for gateway requests where supported.
- Record retries separately rather than hiding them in aggregate latency.

Historical evidence caveat: the seven completed 2026-07-16 batches enforced the
request cap, but their monetary cap was inert. Actual spend remains unverifiable
because the correct control-plane metrics URL is unavailable. No sub-10 USD
compliance claim is made.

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
probe confirmed numeric token fields in successful gateway responses. Future
runs record only synchronized aggregate token and cost data from the metrics API.

Reports must not contain credentials, authorization headers, production learner
data, or raw ephemeral tokens.

### Selection rule

For each capability, discard candidates that fail safety, protocol, or quality
thresholds. Among the remaining candidates, choose by:

1. lowest measured cost
2. lowest p95 latency
3. simplest protocol and operational behavior

A feature receives its own model override only when it materially outperforms the
baseline on this rule.

## Migration phases

### Phase 1: Credential separation

- Source now declares the generic gateway secret used by text and batch STT.
- Source now declares dedicated direct TTS and Realtime secrets.
- Keep `~/.config/truefoundry/gateway.env` as the local source of truth for the
  gateway credential.
- Local legacy OpenAI key cleanup and deployed secret verification remain
  incomplete.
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
- The original STT smoke failed locally with `ENOENT` before network dispatch.
  A corrected-path AIFF-C diagnostic reached the gateway and received redacted
  HTTP 400 because AIFF is unsupported. A supported WAV or browser-format smoke
  is still pending.
- Both listed TTS candidates were probed and failed the current endpoint request.
  TTS remains a direct exception.
- Verify request metadata, strict compatibility, timeouts, and safe error logs.

### Phase 4: Feature evaluation

- The opt-in fixture runner is built.
- All seven catalog-present candidates completed three repetitions within their
  request caps. The monetary cap was not enforced for those historical batches.
- Fail-closed cumulative campaign cost enforcement is now implemented, but
  future execution remains blocked until `AI_METRICS_URL` is supplied.
- Aggregate evidence is reviewed. Protected owner output review and billed-cost
  review remain pending.
- No candidate is selected until those reviews occur.

### Phase 5: Supported-path cutover

- Cut over health, hints, scoring, and probes.
- Cut over batch STT after its acceptance gate.
- Cut over TTS only after its separate compatibility and quality gates.
- Use PolyLab for final human verification.
- Deploy a canary and compare errors and latency before broad use.

### Phase 6: Realtime evaluation

- Investigate the gateway's current Realtime WebSocket support against Willow's
  browser flow.
- Test authorization and streaming semantics in isolation.
- Migrate only if every Realtime exit criterion passes.
- Otherwise retain the documented direct exception.

### Phase 7: Cleanup

- Rotate and retire the old duplicated direct OpenAI key.
- Remove obsolete OpenAI-specific general configuration.
- Retain a dedicated direct secret only while a documented direct capability
  still exists.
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
- Secret separation between gateway and Realtime
- Existing `Completer`, `Speaker`, `Transcriber`, and `RealtimeTokenMinter`
  contracts
- Gateway request headers and metadata
- TTS response and mime handling
- Redacted error behavior

### Existing regression suites

The current health, hint, score, probe, speech, transcription, Realtime token,
client callable, voice, and checkpoint tests remain the regression base. Pure
rubric, verifier, diagnose, and teach-back merge logic should not change.

### Live tests

Live gateway tests are opt-in. They run locally or in a protected environment
with explicit credentials and budget caps. Ordinary pull-request CI must not
make paid model calls.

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

The old general OpenAI key will not be retained indefinitely as a rollback
mechanism. A rollback that needs direct OpenAI must use an intentionally issued
server-side credential.

## Documentation protocol

Documentation updates are part of each migration gate, not final cleanup.

- This design spec records approved decisions, verified capability results, model
  selections, and temporary exceptions while the migration is active.
- The implementation plan records ordered work and verification commands.
- A committed evaluation report records candidate results and the selected
  feature-to-model assignments without secrets or learner data.
- `docs/architecture.md` is updated when a capability is deployed through the
  gateway and whenever a temporary direct path changes.
- Local setup documentation is updated when credential names or emulator startup
  steps change.
- PolyLab guidance is updated when model diagnostics or live verification steps
  change.
- Historical plans remain historical. Add a short supersession note only where
  old credential instructions would otherwise cause unsafe or incorrect setup.
- Every documentation update must state whether a capability is proposed,
  smoke-tested, selected, deployed, or retained as a direct exception.

## Risks and mitigations

### Catalog does not imply endpoint compatibility

Mitigation: every model must pass a capability smoke test before evaluation or
assignment.

### Model behavior changes scoring or safety

Mitigation: use reviewed fixtures, repeated runs, strict validation, and the
existing giveaway verifier. Keep deterministic lesson behavior non-gating.

### TTS APIs vary more than text APIs

Mitigation: preserve the `Speaker` seam, test protocol details first, and retain a
temporary direct path if no gateway model fits.

### Realtime browser security may not map to the gateway

Mitigation: keep a separate direct secret and require equivalent short-lived
authorization before migration.

### Fail-soft behavior can hide migration failures

Mitigation: add provider and model diagnostics, live health checks, an opt-in
integration suite, and canary monitoring before credential retirement.

### Experiments can create uncontrolled spend

Mitigation: require explicit candidate lists, request caps, concurrency limits,
timeouts, and fail-closed cumulative campaign cost reconciliation through the
explicit control-plane metrics endpoint.

### A generic abstraction can grow beyond the need

Mitigation: retain four capability interfaces and two focused provider modules.
Do not add plugin registration, dynamic discovery, or universal provider option
schemas without a concrete provider requirement.

## Acceptance criteria

Current completion status: incomplete and blocked on the metrics URL, owner
quality review, and a supported-format STT smoke.

The migration is complete only when:

- Every model-backed feature has a documented current provider and model.
- Text features pass their quality, safety, latency, and cost gates through the
  gateway.
- Batch STT passes its compatibility and transcript-quality gates through the
  gateway.
- TTS is either verified through the gateway or documented as a direct temporary
  exception with concrete exit criteria.
- Realtime is either verified through the gateway or documented as a direct
  temporary exception with concrete exit criteria.
- Feature code and browser callable interfaces remain provider-neutral.
- Direct provider rollback is localized to configuration and the provider seam.
- No private model key exists in root `.env` or tracked files.
- Obsolete direct keys are rotated and retired.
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
