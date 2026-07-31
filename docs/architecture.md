# Willow: Architecture & Codebase Flow

> Orientation map for the repo: how a learner's tap travels from the UI down to a
> pure engine and back up through persistence. This is the *flow* doc, for the
> shared vocabulary see [`CONTEXT.md`](../CONTEXT.md).

## What Willow is

A mobile-first, **deterministic, no-AI** "learn data structures by doing" web app.
The same state always yields the same feedback. All grading is pure functions, no
model calls. You can play signed-out (a transient in-memory **run**); signing in
saves a thin durable **progress** slice.

## The optional AI layer (Poly)

The deterministic core never calls a model. Phase 2 layers an *optional* Poly
tutor on top through Firebase callable functions, the single AI seam, keeping the
provider credentials in separate server-side secrets. Poly scores a learner's
typed self-explanation at each concept checkpoint and gives action-grounded hints.
Every call is non-gating and falls back to the deterministic lesson on failure.

The active production lesson browser boundary consists of six Firebase callable
functions: `polyHealthCheck`, `polyHint`, `polyScore`, `polyProbe`, `polySpeak`,
and `polyTranscribe`. The implemented `polyRealtimeSession` callable and Cloud
Run relay remain isolated for possible future access, but no current lesson
path invokes them. The emulator-only `polyVoiceCatalog` callable returns
currently authorized, registry-verified voice candidates plus separately
labeled configured defaults for local diagnostics.

Current source assignments and evidence status:

- **Text: configured gateway path with calibrated role defaults.** Health uses
  `openai-group/gpt-5.4-nano`, hints use
  `aws-bedrock/qwen.qwen3-32b-v1-0`, and teach-back scoring and probes use
  `openai-group/gpt-5.4-mini`. A shared `AI_TEXT_MODEL` still overrides every
  role, while `AI_HINT_MODEL`, `AI_SCORE_MODEL`, and `AI_PROBE_MODEL` override
  one role. Mini classified all 16 reviewed post-migration Stack and Queue
  calibration cases correctly after scorer hardening and deterministic
  contradiction guards. Qwen
  retains the strongest bounded hint evidence. Historical billed cost remains
  unavailable.
- **Batch STT: selected gateway-only lesson input, verified locally, not
  deployed.**
  `polyTranscribe` uses the gateway secret and the source default
  `AI_STT_MODEL=openai-group/whisper-1`. Both the scoped ID and `whisper-1`
  returned non-empty transcripts through the transcription endpoint. The scoped
  ID then passed WebM, WAV, Ogg, MP4, and MPEG synthetic fixtures, covering every
  format emitted by the browser recorder selection logic. In the Stack and Queue
  checkpoint, voice mode records one complete browser clip, shows separate
  recording and transcribing states, and calls `polyTranscribe` only after the
  learner stops recording. It does not request a Realtime session or show an
  interim transcript. Recording failure, transcription failure, and empty
  transcripts all return the learner to keyboard input with Continue available.
- **TTS: generic gateway path, no selected production model.** `polySpeak` binds
  `AI_API_KEY`, resolves the configured provider with `feature: "tts"` metadata,
  and returns the provider-reported MIME type. Four authorized TTS IDs were each
  tested with the current and minimal speech request. All eight requests returned
  HTTP 400 without audio bytes, so no candidate is marked verified and
  `AI_TTS_MODEL` deliberately has no fallback default. Failures return null audio
  and preserve the text path.
- **Live voice: isolated future-access relay, unavailable and not deployed.**
  The authenticated `polyRealtimeSession` callable signs a
  short-lived HS256 ticket containing only expiration, nonce, selected model,
  and browser origin. The relay rejects replay within its running process;
  strict rejection across Cloud Run restarts still requires a shared atomic
  replay store. The browser sends 24 kHz mono PCM16 to the Cloud Run WebSocket
  relay, which alone holds `AI_API_KEY`. This generic session and transport code
  remains covered for future use, but the current lesson does not construct the
  client, request a ticket, open a socket, or capture PCM audio. Gateway opening
  handshakes and browser message sizes are bounded, gateway transport requires
  HTTPS, and the ticket secret must contain at least 32 bytes.

  The relay currently implements TrueFoundry's generic
  `/api/llm/v1/realtime?model={catalogModelId}` route. TrueFoundry separately
  documents a provider proxy whose base is
  `wss://{gatewayHost}/live/{providerAccountName}` and whose OpenAI SDK request
  resolves to `/live/{providerAccountName}/realtime?model={rawModelId}`. The
  latter uses an actual provider-account display name and a raw upstream
  Realtime model, not a virtual-model catalog prefix.

  The 2026-07-20 follow-up found 217 authorized catalog IDs and 157 readable
  provider integrations. Authoritative integration metadata contained one
  `audio_transcription` integration, two `text_to_speech` integrations, and no
  `realtime` integration. The readable provider accounts were virtual-model
  groups plus AWS Bedrock; none was an OpenAI, Gemini, Vertex, Azure OpenAI, or
  Azure AI Foundry account supported by `/live`. The historical
  `openai-group/gpt-4o-transcribe` candidate was both absent and the wrong model
  role for TrueFoundry's current OpenAI Live example, which uses a separate
  outer Realtime model.

  Six bounded, no-audio WebSocket probes returned HTTP 404 for all three
  generic model cases and HTTP 400 for all three provider-account cases. No
  WebSocket or session opened. This corrects the earlier interpretation: the
  original 404 did not prove that TrueFoundry lacks Realtime support, but the
  authorized metadata does prove that this account currently lacks a usable
  Realtime integration and Live provider account. The generic URL construction
  still matches published documentation, so no speculative relay change was
  made. No Realtime candidate is present in the voice capability registry,
  `AI_REALTIME_MODEL` has no source fallback, and the relay must remain disabled
  until an authorized route, account, outer model, transcription model, and
  current session schema pass a bounded validation.

`AI_API_KEY` is bound to the normal model callables and Cloud Run relay.
`RELAY_TICKET_SECRET` is shared only by the Firebase ticket issuer and relay.
Provider mode, relay URL, exact origin and model allowlists, and model IDs are
non-secret configuration. The opt-in evaluator uses a strict request cap as its
binding local safety mechanism. Monetary cost is informational when company-side
TrueFoundry data is available and is not enforced by this repository. No
production deployment or Firebase secret mutation occurred during the local
capability evaluation. See the
[2026-07-20 voice gateway evaluation](plans/2026-07-20-voice-gateway-evaluation.md)
for bounded request counts, redacted endpoint evidence, and deployment blockers.

### Hints: the boundary-condition cache seam

Complex-segment hints are all-AI behind the same callable seam, with a server-side
cache enabled **only** for boundary-condition edge cases. The client `diagnose()`
for a complex mechanic emits a giveaway-free `ErrorShape` (`kind` + step) plus a
`boundary` flag and a short structural `configKey` (for example `full-block` or
`head-insert`); these ride along on the hint request and never contain answer
items. The `polyHint` callable branches on `boundary`: boundary cases are
cache-first (look up by a deterministic, sanitized key, otherwise generate,
giveaway-verify, then store), while interior mistakes generate live and never
touch the cache. A cheap phrasing layer varies wording by attempt with no extra
model call, and a finite boundary set is precomputed offline into the same store.
Any failure falls back to the static authored hint, so hints stay non-gating.

The `hintCache` Firestore collection is **server-only**: it is read and written
through the admin SDK (which bypasses security rules), and no client rule is added,
so default-deny keeps it unreadable from the browser. The public callable persists
only keys on an authored boundary allowlist, so a hostile caller cannot poison or
grow the shared cache.

## Tech stack

| Concern        | Choice                                                            |
| -------------- | ----------------------------------------------------------------- |
| UI             | React 19, TypeScript, Vite 8                                      |
| Styling        | Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI, shadcn primitives |
| Animation/viz  | `motion`, `gsap`, `@xyflow/react`, `d3-force`, `d3-hierarchy`     |
| Backend        | Firebase Auth + Cloud Firestore (emulator-first in dev)          |
| Tests          | Vitest (unit), Firebase emulator (integration), Playwright (e2e) |
| Path alias     | `@/*` → `src/*` (see `vite.config.ts`)                            |

## The big idea: three layers

```
┌──────────────────────────────────────────────────────────────┐
│  RENDERER (shallow)   screens/ · components/willow · features/hero │  React, animation
├──────────────────────────────────────────────────────────────┤
│  ENGINE (deep, pure)  features/lesson/*Engine.ts · engine.ts      │  no React/Firebase/anim
├──────────────────────────────────────────────────────────────┤
│  PERSISTENCE (seam)   features/progress/ProgressRepository        │  Firestore | in-memory
└──────────────────────────────────────────────────────────────┘
```

- **Engine** is the deep, pure core: a `(state, action) → state` reducer plus
  selectors. No React, Firebase, or animation deps, so it is fully testable and is
  the project's primary **test surface**.
- **Renderer** is shallow presentation over engine state: it animates snapshots
  and holds no rule logic.
- **Persistence boundary** (`ProgressRepository`) is the only seam the app
  reads/writes progress through. Never Firestore directly. There are two adapters:
  a Firestore one for the app and an in-memory one for tests.

## Runtime composition (the provider stack)

`src/main.tsx` nests the global context providers; everything below reads from them.

```mermaid
flowchart TD
    Root["createRoot(#root)"] --> Theme["ThemeProvider: light/dark"]
    Theme --> Auth["AuthProvider: Firebase Auth user"]
    Auth --> Nav["NavigationProvider: client-side router stack"]
    Nav --> Run["LessonRunProvider: in-memory runs + persistence"]
    Run --> Course["CourseProgressProvider: derived progress + streak"]
    Course --> App["App: renders the active screen"]
```

Why this order matters: `LessonRunProvider` sits **above** the screen router, so an
in-flight run survives a detour to the Sign-In screen (that's what makes anonymous
"carry-up" on sign-in possible).

## Screen flow (the router)

There is no router dependency. `src/lib/navigation.tsx` is a tiny **stack-based
router**: `Screen` is a discriminated union, `navigate`/`replace`/`back` push and
pop a stack, and `App.tsx` switches on `screen.name`.

```mermaid
flowchart LR
    Home -->|choose course| ChooseCourse
    Home -->|continue| Lesson
    ChooseCourse --> CourseDetail
    CourseDetail -->|start/resume| Lesson
    Lesson -->|mastery gate met| Completion
    Lesson -.->|save/unlock intent| SignIn
    SignIn -.->|back| Lesson
    Home --> Progress
    Home --> Profile --> Settings
```

`AppShell` wraps every screen and shows the bottom nav only on the top-level tabs
(`home`, `courses`, `course`, `progress`, `profile`, `settings`).

## The lesson plug-in architecture

A lesson is a self-contained **module** behind one interface
(`features/lesson/lessonModule.ts`): `create`, `reducer`, `toProgress`, `resume`,
`hasProgress`, selectors, and a presentational `Stage`. The shared chrome stays
lesson-agnostic, so **adding a lesson is one catalog entry plus one module**: never
a change to the seam.

```mermaid
flowchart TD
    Catalog["lessons/catalog.ts<br/>single source of truth<br/>(ids, names, unlock rules, lazy load thunks)"]
    Catalog --> Registry["lessons/registry.tsx<br/>lazy 'future' previews (code-split)"]
    Catalog --> Lessons["features/lesson/lessons.ts<br/>playable module registry"]
    Host["lessons/LessonHost.tsx<br/>routes a lessonId"] --> Playable{"playable?"}
    Playable -->|yes| Player["screens/LessonPlayer.tsx<br/>shared chrome + module.Stage"]
    Playable -->|no| Registry
    Lessons --> Player
    Player -->|dispatch action| Engine["features/lesson/*Engine.ts<br/>pure reducer + gradeAnswer"]
    Engine -->|new state| Player
```

- **`catalog.ts`**: the static list of courses/lessons and all the *derived*
  helpers (`isLessonUnlocked`, `derivePathNodes`, `deriveCourseProgress`,
  `currentLessonId`). Progress-dependent state is always derived from real
  `LessonProgress`, never stored on the catalog.
- **`registry.tsx`**: turns every lesson with a `load` thunk into a `React.lazy`
  chunk so heavy libs (`@xyflow/react`, `d3-*`, `gsap`) stay out of the main bundle.
- **`features/lesson/lessons.ts`**: maps each *playable* lesson id to its
  `LessonModule` (currently Stacks & Queues, Arrays, Linked Lists).
- **`engine.ts`**, the shared engine core: `LessonAction`/`LessonProgress` shapes,
  the feedback machine, and `gradeAnswer` (the on-fire combo + mastery counters)
  reused by every lesson engine.

### Where a lesson's code lives

| Piece            | Location                                     |
| ---------------- | -------------------------------------------- |
| Pure engine      | `src/features/lesson/<name>Engine.ts`        |
| Module + `Stage` | `src/lessons/<name>.tsx` (+ `src/lessons/<name>/`) |
| Catalog entry    | `src/lessons/catalog.ts`                      |
| Playable wiring  | `src/features/lesson/lessons.ts`             |

## Run vs. progress & the reconcile flow

Two shapes, one boundary (see `CONTEXT.md` for the full definitions):

- **Run** (`LessonState`): the transient, full in-memory lesson. Lives while you
  play; a refresh wipes an anonymous run.
- **Progress** (`LessonProgress`): the thin durable slice saved per signed-in user.

`LessonRunProvider` keeps one run per lesson id and persists durable changes
optimistically (off the hot path). On sign-in it **reconciles** local run vs.
server progress through the pure `reconcile` decision:

```mermaid
sequenceDiagram
    participant UI as LessonPlayer
    participant Run as LessonRunProvider
    participant Repo as ProgressRepository
    participant FS as Firestore

    Note over Run: user becomes signed-in
    Run->>Repo: ensureUser + getProgress(uid, lessonId)
    Repo->>FS: read
    FS-->>Repo: server progress | null
    Repo-->>Run: server progress
    Note over Run: reconcile(local, server)
    alt server has progress
        Run->>UI: resume (server wins, no merge)
    else new account with in-flight run
        Run->>Repo: saveProgress (one-time carry-up)
    else nothing earned
        Run-->>Run: noop
    end
    UI->>Run: dispatch(answer)
    Run->>Repo: saveProgress (optimistic, debounced by signature)
```

`CourseProgressProvider` then overlays the live run on top of the server snapshot so
the Home dashboard, course path, and Progress tab always show honest, derived
numbers: including for anonymous runs that never persist.

## Repository map

| Path                          | Responsibility                                             |
| ----------------------------- | --------------------------------------------------------- |
| `src/screens/`                | Full-screen views (Home, Lesson player, Completion, …)    |
| `src/lessons/`                | Lesson modules, catalog, registry, per-lesson visuals     |
| `src/features/lesson/`        | Pure engines, the `LessonModule` seam, the run provider   |
| `src/features/progress/`      | `ProgressRepository` + adapters, reconcile, analytics     |
| `src/features/hero/`          | Animated hero visuals (structure columns, stack/queue)    |
| `src/features/home/`          | Home "vision vs. dashboard" mode logic                    |
| `src/components/willow/`      | App-specific presentational components (chrome, cards)    |
| `src/components/rewire/`      | Drag-to-rewire interaction primitives (linked lists)      |
| `src/components/ui/`          | shadcn/Radix primitives (button, card, input)             |
| `src/lib/`                    | Cross-cutting providers: auth, navigation, theme, firebase |
| `src/dev/`                    | Dev-only Dev Gallery (entry: `gallery.html`)              |
| `src/test/`                   | Test setup                                                 |
| `e2e/`                        | Playwright end-to-end specs                               |

## Testing surfaces

| Layer            | Tool                          | Command                |
| ---------------- | ----------------------------- | ---------------------- |
| Engine / pure    | Vitest (`*.test.ts`)          | `npm test`             |
| Firestore rules/repo | Vitest + Firebase emulator | `npm run test:emulator` |
| Full flow        | Playwright + emulator         | `npm run e2e`          |

The engine is the primary test surface: assert behavior through the reducer and
selectors rather than the React tree.

## Build & deploy notes

- `index.html` → app entry (`src/main.tsx`). `gallery.html` → the dev-only Dev
  Gallery (`src/dev/gallery.tsx`); it is served by Vite in dev but is **not** a
  build input, so production only ships the app.
- `npm run dev` runs the gallery with HMR (it reloads on every edit). For a stable
  view that doesn't refresh while an agent edits files, run `npm run gallery`: a
  second dev server on port 5174 with HMR off. It shares the same source, so a
  manual browser refresh re-syncs it to the latest.
- `npm run build` = `tsc -b && vite build` → `dist/` → Firebase Hosting
  (`firebase.json` serves `dist` with SPA rewrites).
- Dev/test always talk to the **emulators** via a `demo-` project id, so the app can
  never reach a real Firebase project locally (`src/lib/firebase.ts`).
