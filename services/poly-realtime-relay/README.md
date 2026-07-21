# Poly Realtime Relay

This Cloud Run service is the only long-lived connection between a browser and
TrueFoundry's Realtime API. It holds `AI_API_KEY` in Cloud Run secret storage
and never accepts a provider credential from a browser.

## Local run

```sh
npm install
AI_API_KEY=... \
RELAY_TICKET_SECRET=... \
RELAY_ALLOWED_ORIGINS=http://localhost:5173 \
RELAY_ALLOWED_MODELS=REPLACE_WITH_VERIFIED_REALTIME_MODEL \
TRUEFOUNDRY_GATEWAY_BASE_URL=https://tfy.promptlens.trilogy.com/api/llm \
npm run build && npm start
```

The health check is `GET /health`. The WebSocket endpoint is `/realtime`.

## Integration contract

### Functions ticket issuer

The `polyRealtimeSession` callable returns a relay URL and a signed ticket. It
authenticates the caller before issuing a ticket and never returns a provider
credential. Configure the Functions runtime with:

- `REALTIME_RELAY_URL`: the public `wss://.../realtime` endpoint.
- `RELAY_ALLOWED_ORIGINS`: the same exact comma-separated browser origins used
  by the relay.
- `RELAY_ALLOWED_MODELS`: the same exact comma-separated verified Realtime
  model IDs used by the relay.
- `AI_REALTIME_MODEL`: one model in `RELAY_ALLOWED_MODELS`.
- `RELAY_TICKET_TTL_MS`: 10,000 through 300,000 milliseconds. The default is
  60,000.
- `RELAY_TICKET_SECRET`: a Firebase Secret Manager value identical to the
  Cloud Run secret version and at least 32 bytes long.

The relay accepts a compact JWS with:

- Header: exactly `{"alg":"HS256","typ":"JWT"}`.
- Payload: exactly `{"exp":number,"nonce":string,"model":string,"origin":string}`.
- Signature: HMAC SHA-256 over `base64url(header) + "." + base64url(payload)`,
  encoded as base64url.
- `exp`: Unix epoch milliseconds. A ticket whose `exp` is less than or equal
  to the relay clock is expired.
- `nonce`: a cryptographically random, unique value.
- `model`: one item from `RELAY_ALLOWED_MODELS`.
- `origin`: one exact item from `RELAY_ALLOWED_ORIGINS`.

Use `signRelayTicket` with the secret shared through `RELAY_TICKET_SECRET`, or
produce a byte-for-byte compatible token. The relay validates the signature,
expiration, origin, allowed model, and one-time nonce consumption before it
opens the TrueFoundry connection.

`InMemoryReplayStore` rejects replay only within one running relay process. The
supplied Cloud Run configuration therefore fixes `maxScale` at one, but a
process restart still clears replay history. Replace it with an atomic shared
`TicketReplayStore` before claiming strict single use across restarts or
increasing the maximum scale.

### Browser client

Open `wss://<relay-host>/realtime` from an origin in
`RELAY_ALLOWED_ORIGINS`. The first WebSocket application message must be:

```json
{"type":"relay.start","ticket":"<compact-jws>"}
```

After the ticket is accepted, the relay configures the gateway transcription
session. Wait for this message before starting microphone capture:

```json
{"type":"relay.ready"}
```

Then send microphone chunks only as:

```json
{"type":"audio.append","audio":"<base64-pcm16>"}
```

Audio is mono, signed PCM16 little-endian at 24,000 Hz. Each decoded chunk must
be no larger than `RELAY_MAX_AUDIO_BYTES` (32,768 bytes by default). Do not
send a provider URL, provider key, model selection, session configuration, or
arbitrary gateway event from the browser.

After readiness, the relay returns transcript events as:

```json
{"type":"transcript.delta","itemId":"<gateway-item-id>","text":"partial"}
```

or:

```json
{"type":"transcript.completed","itemId":"<gateway-item-id>","text":"final"}
```

It may also return:

```json
{"type":"relay.error","code":"gateway_error"}
```

Close reasons are deliberately generic: invalid tickets close with `1008
invalid_ticket`, unsupported models with `1008 unsupported_model`, invalid
browser messages with `1003 invalid_message`, gateway failures with `1011
gateway_failure`, and idle connections with `1000 idle_timeout`.

## Deployment

`cloudrun.service.yaml` binds `AI_API_KEY` and `RELAY_TICKET_SECRET` from
Secret Manager. Before replacing the service, substitute the image URI, exact
browser origins, and verified Realtime model IDs:

```sh
gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/REPOSITORY/poly-realtime-relay:TAG .
gcloud run services replace cloudrun.service.yaml --region REGION
```

Cloud Run serves WebSockets over the normal public HTTPS endpoint. Origin
allowlisting is enforced during WebSocket upgrade, and the service does not log
request bodies, tickets, audio, authorization headers, or gateway responses.
