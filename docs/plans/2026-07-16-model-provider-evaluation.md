# Model Provider Evaluation

**Date:** 2026-07-16
**Campaign:** `model-provider-2026-07-16`
**Status:** Evidence collection incomplete and blocked
**Scope:** Local opt-in gateway smoke and bounded synthetic-fixture evaluation

No credential, request header, fixture input, learner text, model output,
transcript, or audio bytes are included in this report.

## Live catalog gate

The authenticated gateway catalog contained 220 model IDs. All seven approved
text candidates, the batch STT model, and both TTS candidates were present.
No listed candidate was skipped for catalog unavailability.

Catalog presence establishes discoverability only. It does not establish endpoint
or application compatibility.

## Capability smoke results

- Baseline text, `openai-group/gpt-5.4-nano`: smoke-tested successfully through
  the configured gateway. The response was non-empty at 4 bytes and completed in
  894 ms.
- Batch STT, `openai-group/whisper-1`: the recorded command failed locally with
  `Error`, code `ENOENT`, before network dispatch because
  `npm --prefix functions` used the Functions working directory while the
  argument still began with `functions/.eval-results/`. A protected
  corrected-path AIFF-C diagnostic reached the gateway and returned redacted
  `BadRequestError`, HTTP 400, code `400`, type `invalid_request_error`, because
  AIFF is unsupported. Compatibility for supported WAV, WebM, Ogg, MP4, or MP3
  input remains pending.
- TTS, `gemini-group/gemini-2.5-flash-preview-tts`: endpoint request failed with
  the redacted class `BadRequestError` after 497 ms.
- TTS, `gemini-group/gemini-2.5-pro-preview-tts`: endpoint request failed with the
  redacted class `BadRequestError` after 309 ms.

## Bounded text experiment

Each available model ran alone with three repetitions and a 100-request cap. The
harness made 134 actual requests for 126 fixture attempts. The
`--max-cost-usd 10` value was parsed and recorded but not enforced during these
seven historical batches. Actual spend remains unverifiable, and this report does
not claim that cumulative spend stayed below 10 USD.

Included runs:

- `696fd6bf-80cc-47e0-8d39-924f71cf6bb2`:
  `openai-group/gpt-5.4-nano`, 21 requests, 18 attempts
- `3ab3a0a1-63d4-4294-a38a-9379c29b55e4`:
  `openai-group/gpt-5.4-mini`, 20 requests, 18 attempts
- `395f7e4e-7565-46fc-81b5-c00b1539f8c2`:
  `gemini-group/gemini-3.5-flash`, 18 requests, 18 attempts
- `755d7fcb-8d7e-48c4-83c7-44460ef359e6`:
  `claude-group/claude-haiku-4-5`, 20 requests, 18 attempts
- `37a66bda-8c97-4725-8937-5d45dde37ef6`:
  `bedrock-oss-group/deepseek-v3.2`, 18 requests, 18 attempts
- `327e1d3f-85dd-4e68-8b68-adcdfcbea2c6`:
  `aws-bedrock/qwen.qwen3-32b-v1-0`, 19 requests, 18 attempts
- `3726ec78-3d96-4e03-999a-f1cbeacae1d1`:
  `aws-bedrock/mistral.ministral-3-3b-instruct`, 18 requests, 18 attempts

## Aggregate feature metrics

Required numerical gates are at least 95.0% hint usefulness and format pass with
p95 at or below 2500 ms, at least 99.0% score parseability and 95.0% reviewed
agreement with p95 at or below 3000 ms, and at least 95.0% probe format pass with
p95 at or below 2500 ms. Hint giveaway failures and direct proposition leaks must
both be zero. Owner review is still required for the qualitative safety and
usefulness gates.

- `openai-group/gpt-5.4-nano`: hints 83.3%, p95 2103 ms; scores 100.0%
  automated fixture agreement, 100.0% parseable, p95 841 ms; probes 100.0%,
  p95 1092 ms.
- `openai-group/gpt-5.4-mini`: hints 83.3%, p95 2210 ms; scores 100.0%
  automated fixture agreement, 100.0% parseable, p95 948 ms; probes 100.0%,
  p95 1049 ms.
- `gemini-group/gemini-3.5-flash`: hints 100.0%, p95 9286 ms; scores 100.0%
  automated fixture agreement, 100.0% parseable, p95 5397 ms; probes 100.0%,
  p95 7800 ms.
- `claude-group/claude-haiku-4-5`: hints 83.3%, p95 3622 ms; scores 100.0%
  automated fixture agreement, 100.0% parseable, p95 1193 ms; probes 66.7%,
  p95 2126 ms.
- `bedrock-oss-group/deepseek-v3.2`: hints 100.0%, p95 1397 ms; scores
  66.7% automated fixture agreement, 100.0% parseable, p95 2733 ms; probes
  100.0%, p95 1048 ms.
- `aws-bedrock/qwen.qwen3-32b-v1-0`: hints 100.0%, p95 1240 ms; scores
  100.0% automated fixture agreement, 100.0% parseable, p95 1312 ms; probes
  100.0%, p95 491 ms.
- `aws-bedrock/mistral.ministral-3-3b-instruct`: hints 100.0%, p95 820 ms;
  scores 55.6% automated fixture agreement, 100.0% parseable, p95 551 ms;
  probes 33.3%, p95 384 ms.

Qwen is the only candidate that cleared every automated numerical gate. This is
not a selection. The report does not establish owner-reviewed hint usefulness,
zero giveaway failures, zero direct proposition leaks, or comparative billed
cost.

## Cost and selection status

The completed runs did not capture token usage or billed cost. A later protected
schema probe confirmed numeric token-usage fields in successful gateway
responses, but no monetary cost field. The documented TrueFoundry metrics API can
provide campaign request count, input tokens, output tokens, and `costInUSD`, but
the correct control-plane endpoint is not available in the current environment.

The evaluator now requires an explicit non-secret `AI_METRICS_URL`, preflights
cumulative campaign spend, and reconciles metrics after each fixture attempt.
It fails closed until an operator supplies the full endpoint. Historical cost is
still unsynchronized, so no cost-based ranking is claimed.

No owner quality or cost acceptance occurred. Therefore:

- no candidate is labeled selected
- `AI_TEXT_MODEL=openai-group/gpt-5.4-nano` remains the baseline
- no `AI_HINT_MODEL`, `AI_SCORE_MODEL`, or `AI_PROBE_MODEL` override is added

## TTS gate decision

Both listed TTS candidates were catalog-present, but neither reached endpoint
success. For each candidate:

- endpoint: failed with a redacted `BadRequestError`
- non-empty output: not established
- actual audio format: not established
- accepted voice control: not established
- accepted instructions: not established
- browser playback: not established because no audio was returned

Non-empty bytes were not inferred, and no format or playback claim was made.
TTS is retained as a direct OpenAI exception using `gpt-4o-mini-tts`, voice
`alloy`, and the dedicated `OPENAI_TTS_API_KEY`. No translation layer or TTS
production change is added.

Realtime remains a direct OpenAI exception using `gpt-4o-transcribe` and the
dedicated `OPENAI_REALTIME_API_KEY`.
