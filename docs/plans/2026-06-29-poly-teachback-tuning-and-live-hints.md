# Poly Teach-back Tuning + Live Hints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Poly teach-back accept genuinely-correct answers (stop being too strict), make the live AI demo runnable from the dev gallery, and fix the lesson-to-lesson transition bug so the "next lesson" never points back at a finished one.

**Architecture:** Four focused increments, three of them deterministic and unit-testable without the model. (1) Teach-back gets cumulative per-proposition scoring (a verdict never regresses across exchanges) plus a looser pass rule (partial counts, or two-thirds covered), as pure client helpers. (2) The abstract third proposition in the stacks/queues rubrics is reworded to plainer language. (3) The signed-out progress overlay merges every touched in-memory run onto the saved snapshot, not just the active lesson. (4) A convenience npm script builds the functions and starts the auth/firestore/functions emulators so the gallery's PolyLab Live mode returns real AI.

**Tech stack:** React 19 + TypeScript, Vitest + Testing Library, Vite (gallery on a separate entry), Firebase callable Cloud Functions (`gpt-4o-mini`) behind the emulator, oxlint.

---

## Scope and decisions (from the owner)

- **Teach-back fix = "model-only but looser."** No deterministic token grading. Fix the cumulative-scoring bug, relax the pass rule to allow partial / two-thirds, and soften the abstract P3. The scorer prompt and model stay as-is.
- **Live AI = wire it up + add a script.** The owner supplies the key in `functions/.secret.local`; this plan adds the emulator script and points the PolyLab banner at it. (No key value is committed; `*.local` is already gitignored.)
- **Hints = make the existing ones fire live and verify.** The simple-path hints already work for three skills (S&Q construct, Arrays grow). No new hint infra (no cache, boundary, precompute, or stall nudge). The only real change hints need is the emulator script from Task 5, then verification.
- **Rename = minimal.** The lesson eyebrow literally still said "Quick check". Flip that single visible label to "Teach-back" to match what the owner calls it. The heavy `PolyCheckpoint` to `Teachback` symbol/file rename is out of scope.

## Out of scope (explicit)

- The edge-case hint cache pipeline (`docs/plans/2026-06-28-poly-hint-edge-cache-pipeline.md`).
- The full Teach-back symbol rename (`docs/plans/2026-06-28-teachback-rename.md`).
- The anonymous sign-in carry-up rules bug (`firestore.rules` `isValidLessonProgress`), which is a separate issue documented in `e2e/tracer.spec.ts`.
- Voice prompt-copy reframing ("Teach it back: ...") and PolyLab voice toggle.

## File map

- Create: `src/features/poly/teachbackScore.ts` (pure merge + pass + weakest) and `src/features/poly/teachbackScore.test.ts`.
- Modify: `src/lessons/stacksQueues/PolyCheckpoint.tsx` (use merged scoring + looser pass; flip the eyebrow label).
- Modify: `src/lessons/stacksQueues/Stage.checkpoint.test.tsx` (label assertion "Quick check" to "Teach-back").
- Modify: `functions/src/poly/rubrics.ts` (reword stacks P3 and queues P3 text; tokens unchanged).
- Create: `src/features/progress/mergeLessonProgress.ts` (pure merge + overlay) and `src/features/progress/mergeLessonProgress.test.ts`.
- Modify: `src/features/lesson/useLessonRun.tsx` (expose `runProgressByLesson` for all touched runs).
- Modify: `src/features/progress/CourseProgressProvider.tsx` (overlay all runs via `overlayRunProgress`).
- Modify: `package.json` (add an `emulators:ai` script).
- Modify: `src/screens/PolyLab.tsx` (point the Live banner at the new script).

---

## Task 1: Teach-back scoring helpers (pure, client)

**Files:**
- Create: `src/features/poly/teachbackScore.ts`
- Test: `src/features/poly/teachbackScore.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/features/poly/teachbackScore.test.ts`:
```ts
import { describe, it, expect } from "vitest"
import { mergeScores, isTeachbackPass, pickWeakest } from "./teachbackScore"
import type { PropScore } from "@/lib/ai/polyClient"

const s = (id: string, verdict: PropScore["verdict"]): PropScore => ({ id, verdict })

describe("mergeScores", () => {
  it("keeps the best verdict per proposition across turns", () => {
    const turn1 = [s("P1", "covered"), s("P2", "covered"), s("P3", "missing")]
    const turn2 = [s("P1", "missing"), s("P2", "partial"), s("P3", "covered")]
    expect(mergeScores(turn1, turn2)).toEqual([
      s("P1", "covered"),
      s("P2", "covered"),
      s("P3", "covered"),
    ])
  })

  it("returns next unchanged when prior is empty", () => {
    const turn = [s("P1", "partial")]
    expect(mergeScores([], turn)).toEqual(turn)
  })

  it("returns prior unchanged when next is empty (a scoring error)", () => {
    const prior = [s("P1", "covered")]
    expect(mergeScores(prior, [])).toEqual(prior)
  })
})

describe("isTeachbackPass", () => {
  it("passes when nothing is missing (partial counts)", () => {
    expect(isTeachbackPass([s("P1", "covered"), s("P2", "partial"), s("P3", "partial")])).toBe(
      true,
    )
  })

  it("passes on two-thirds covered even with one missing", () => {
    expect(isTeachbackPass([s("P1", "covered"), s("P2", "covered"), s("P3", "missing")])).toBe(
      true,
    )
  })

  it("fails when the majority is missing", () => {
    expect(isTeachbackPass([s("P1", "covered"), s("P2", "missing"), s("P3", "missing")])).toBe(
      false,
    )
  })

  it("never passes empty scores", () => {
    expect(isTeachbackPass([])).toBe(false)
  })
})

describe("pickWeakest", () => {
  it("prefers the first missing, then the first partial, then null", () => {
    expect(pickWeakest([s("P1", "covered"), s("P2", "partial"), s("P3", "missing")])).toBe("P3")
    expect(pickWeakest([s("P1", "covered"), s("P2", "partial")])).toBe("P2")
    expect(pickWeakest([s("P1", "covered")])).toBeNull()
  })
})
```

- [ ] **Step 2: Run it to verify failure**

Run: `npm test -- teachbackScore`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/features/poly/teachbackScore.ts`**

```ts
import type { PropScore } from "@/lib/ai/polyClient"

type Verdict = PropScore["verdict"]

const RANK: Record<Verdict, number> = { missing: 0, partial: 1, covered: 2 }

/** Keep the best verdict seen for each proposition across exchanges, so prior
 * coverage is never lost when a later turn answers only one gap. This is the
 * core fix for "I said the right thing but it stopped counting it". */
export function mergeScores(prev: PropScore[], next: PropScore[]): PropScore[] {
  const best = new Map<string, Verdict>()
  const order: string[] = []
  for (const sc of [...prev, ...next]) {
    const current = best.get(sc.id)
    if (current === undefined) order.push(sc.id)
    if (current === undefined || RANK[sc.verdict] > RANK[current]) best.set(sc.id, sc.verdict)
  }
  return order.map((id) => ({ id, verdict: best.get(id)! }))
}

/** Looser pass: succeed if nothing is missing (partial counts), or if at least
 * two-thirds of the propositions are fully covered. Empty scores never pass (a
 * scoring failure must not read as success). Non-gating either way. */
export function isTeachbackPass(scores: PropScore[]): boolean {
  if (scores.length === 0) return false
  const covered = scores.filter((sc) => sc.verdict === "covered").length
  const missing = scores.filter((sc) => sc.verdict === "missing").length
  if (missing === 0) return true
  return covered >= Math.ceil((2 / 3) * scores.length)
}

/** The next gap to probe: the first missing, else the first partial, else none. */
export function pickWeakest(scores: PropScore[]): string | null {
  return (
    scores.find((sc) => sc.verdict === "missing")?.id ??
    scores.find((sc) => sc.verdict === "partial")?.id ??
    null
  )
}
```

- [ ] **Step 4: Run it to verify pass**

Run: `npm test -- teachbackScore`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/poly/teachbackScore.ts src/features/poly/teachbackScore.test.ts
git commit -m "feat(teachback): cumulative verdict merge + looser pass rule (pure)"
```

---

## Task 2: Wire merged scoring + looser pass into PolyCheckpoint, flip the label

**Files:**
- Modify: `src/lessons/stacksQueues/PolyCheckpoint.tsx`
- Modify: `src/lessons/stacksQueues/Stage.checkpoint.test.tsx`

- [ ] **Step 1: Import the helpers and add a cross-turn scores ref**

In `src/lessons/stacksQueues/PolyCheckpoint.tsx`, add the import next to the other `@/features/poly` import:
```tsx
import { mergeScores, isTeachbackPass, pickWeakest } from "@/features/poly/teachbackScore"
```
Add a ref alongside `submittingRef` (around line 117):
```tsx
  const submittingRef = useRef(false)
  // The merged best-verdict-per-proposition across all exchanges this session, so
  // a later narrow answer never drops earlier coverage (the "too strict" bug).
  const scoresRef = useRef<PropScore[]>([])
```

- [ ] **Step 2: Replace the score/branch block in `submit`**

In `submit`, replace the current block (the `const res = await scoreExplanation(...)` through the `if (allCovered || ...)` branch, currently lines ~195-205) with:
```tsx
      const res = await scoreExplanation({ conceptId, explanation: trimmed })
      const merged = mergeScores(scoresRef.current, res.scores)
      scoresRef.current = merged
      setScores(merged)
      const n = exchanges + 1
      setExchanges(n)
      const pass = isTeachbackPass(merged)
      const weakest = pickWeakest(merged)
      if (pass || n >= maxExchanges || !weakest) {
        setSucceeded(pass)
        setPhase("done")
        return
      }
      const probe = await requestProbe({
        conceptId,
        propositionId: weakest,
        explanation: trimmed,
      })
```
Leave the rest of the `try` (the `if (!probe.question)` handling and the question reset) and the `catch` / `finally` unchanged. The server's `res.weakest` is intentionally no longer used: the next probe targets the weakest of the MERGED state so an already-covered proposition is never re-probed.

- [ ] **Step 3: Flip the visible eyebrow label**

In the same file, change the eyebrow (line ~240) from:
```tsx
          <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">
            Quick check
          </span>
```
to use `Teach-back` in place of `Quick check`. Leave the question prompt (`In your own words, explain ${conceptName}.`) unchanged.

- [ ] **Step 4: Update the Stage checkpoint test label assertions**

In `src/lessons/stacksQueues/Stage.checkpoint.test.tsx`, change line 48 `screen.getByText(/Quick check/i)` to `screen.getByText(/Teach-back/i)` and line 54 `screen.queryByText(/Quick check/i)` to `screen.queryByText(/Teach-back/i)`.

- [ ] **Step 5: Run the S&Q teach-back tests**

Run: `npm test -- src/lessons/stacksQueues/PolyCheckpoint src/lessons/stacksQueues/Stage.checkpoint`
Expected: PASS. (PolyCheckpoint.test.tsx is unaffected by the merge: its "covers everything" case returns `[{P1 covered}]` so `isTeachbackPass` is true; its cap case returns `[{P1 missing}]` twice so it probes once then stops at the cap; the voice test's prompt string is unchanged.)

- [ ] **Step 6: Commit**

```bash
git add src/lessons/stacksQueues/PolyCheckpoint.tsx src/lessons/stacksQueues/Stage.checkpoint.test.tsx
git commit -m "feat(teachback): merge verdicts across turns, looser pass, Teach-back label"
```

---

## Task 3: Soften the abstract P3 in stacks/queues rubrics

**Files:**
- Modify: `functions/src/poly/rubrics.ts`

- [ ] **Step 1: Reword stacks P3 text (keep answerTokens)**

In `functions/src/poly/rubrics.ts`, change the stacks P3 `text` (line ~24) from:
```ts
      text: "The order is a consequence of the top-only access rule, not a separate rule",
```
to:
```ts
      text: "The last-in-first-out order happens simply because the top is the only item you can reach",
```
Leave its `answerTokens` line unchanged (the no-giveaway verifier for hints still keys off the same tokens).

- [ ] **Step 2: Reword queues P3 text (keep answerTokens)**

Change the queues P3 `text` (line ~51) from:
```ts
      text: "The arrival order is preserved across the whole structure",
```
to:
```ts
      text: "Items come out in the same order they went in",
```
Leave its `answerTokens` unchanged.

- [ ] **Step 3: Run the functions tests**

Run: `npm --prefix functions test`
Expected: PASS. (No test asserts the real P3 strings; `verifier.test.ts` uses its own fixture rubric. The hint path keys off `answerTokens`, which are unchanged.)

- [ ] **Step 4: Commit**

```bash
git add functions/src/poly/rubrics.ts
git commit -m "feat(teachback): plainer P3 wording for stacks/queues rubrics"
```

---

## Task 4: Fix the lesson-transition overlay (merge all runs, not just the active one)

**Why:** `CourseProgressProvider` overlays only the ACTIVE lesson's in-memory run onto the saved snapshot. Signed out (no server snapshot), after a second completion the earlier completions are dropped, so `derivePathNodes` / `currentLessonId` recompute "next" against missing history and the CTA can point back at a finished lesson. The in-memory runs for every touched lesson already live in `runsRef`; expose and merge them all.

**Files:**
- Create: `src/features/progress/mergeLessonProgress.ts`
- Test: `src/features/progress/mergeLessonProgress.test.ts`
- Modify: `src/features/lesson/useLessonRun.tsx`
- Modify: `src/features/progress/CourseProgressProvider.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/features/progress/mergeLessonProgress.test.ts`:
```ts
import { describe, it, expect } from "vitest"
import { mergeLessonProgress, overlayRunProgress } from "./mergeLessonProgress"
import type { LessonProgress } from "@/features/lesson/engine"

const p = (
  counters: Record<string, number>,
  currentPart: string,
  completed: boolean,
): LessonProgress => ({ counters, currentPart, completed })

describe("mergeLessonProgress", () => {
  it("prefers a completed slice over an unfinished one (either order)", () => {
    const done = p({ a: 3 }, "end", true)
    const partial = p({ a: 5 }, "mid", false)
    expect(mergeLessonProgress(partial, done)).toBe(done)
    expect(mergeLessonProgress(done, partial)).toBe(done)
  })

  it("prefers more answered counters among equally-(in)complete slices", () => {
    const less = p({ a: 1 }, "p1", false)
    const more = p({ a: 4 }, "p2", false)
    expect(mergeLessonProgress(less, more)).toBe(more)
  })
})

describe("overlayRunProgress", () => {
  it("keeps earlier completed runs, not just the active lesson", () => {
    const out = overlayRunProgress(
      {},
      {
        intro: p({}, "end", true),
        "stacks-and-queues": p({ pops: 3 }, "mid", false),
      },
    )
    expect(out.intro?.completed).toBe(true)
    expect(out["stacks-and-queues"]?.completed).toBe(false)
  })

  it("does not downgrade a completed server lesson", () => {
    const out = overlayRunProgress({ intro: p({}, "end", true) }, { intro: p({}, "mid", false) })
    expect(out.intro?.completed).toBe(true)
  })
})
```

- [ ] **Step 2: Run it to verify failure**

Run: `npm test -- mergeLessonProgress`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/features/progress/mergeLessonProgress.ts`**

```ts
import type { LessonProgress } from "@/features/lesson/engine"
import type { ProgressByLesson } from "@/lessons/catalog"

/** A monotone score so the more-complete slice wins a merge: a completed lesson
 * always beats an unfinished one; among equals, more answered counters win. */
function progressScore(p: LessonProgress): number {
  const counts = Object.values(p.counters).reduce((a, b) => a + b, 0)
  return (p.completed ? 1_000_000 : 0) + counts
}

/** Pick the more-complete of two progress slices for the same lesson. Ties go to
 * `b` (the live run), which is the freshest in-memory truth. */
export function mergeLessonProgress(a: LessonProgress, b: LessonProgress): LessonProgress {
  return progressScore(b) >= progressScore(a) ? b : a
}

/** Overlay every touched in-memory run onto the persisted snapshot, keeping the
 * more-complete slice per lesson. Replaces the active-only overlay so a signed-out
 * learner's earlier completions are not dropped after a later one. */
export function overlayRunProgress(
  server: ProgressByLesson,
  runProgress: ProgressByLesson,
): ProgressByLesson {
  const merged: ProgressByLesson = { ...server }
  for (const [id, run] of Object.entries(runProgress)) {
    if (!run) continue
    const existing = merged[id]
    merged[id] = existing ? mergeLessonProgress(existing, run) : run
  }
  return merged
}
```

- [ ] **Step 4: Run it to verify pass**

Run: `npm test -- mergeLessonProgress`
Expected: PASS.

- [ ] **Step 5: Expose `runProgressByLesson` from `useLessonRun`**

In `src/features/lesson/useLessonRun.tsx`:

Update the catalog import to also bring the type:
```tsx
import { LIVE_LESSON_ID, type ProgressByLesson } from "@/lessons/catalog"
```
Add `useMemo` to the React import if not already present (it is). Add the field to the context interface:
```tsx
interface LessonRunValue {
  lessonId: string
  module: LessonModule<unknown>
  state: unknown
  dispatch: RunDispatch
  /** This session's per-day answer activity (overlay for the progress page). */
  sessionActivity: ActivityDay[]
  /** Durable progress for every touched in-memory run (all lessons, not just the
   * active one), so the catalog overlay never drops earlier completions. */
  runProgressByLesson: ProgressByLesson
}
```
Just before the `value` memo (after `sessionActivity` is computed, around line 254), compute the map from all runs:
```tsx
  const runProgressByLesson = useMemo<ProgressByLesson>(() => {
    const out: ProgressByLesson = {}
    for (const [key, runState] of Object.entries(runsRef.current)) {
      if (key.startsWith("playtest:")) continue
      const mod = getLessonModule(key)
      if (mod.hasProgress(runState)) out[key] = mod.toProgress(runState)
    }
    return out
    // Recompute when the active run mutates (state) or the lesson switches (runKey).
  }, [state, runKey])
```
Add it to the value memo and its deps:
```tsx
  const value = useMemo<LessonRunValue>(
    () => ({ lessonId, module, state, dispatch, sessionActivity, runProgressByLesson }),
    [lessonId, module, state, dispatch, sessionActivity, runProgressByLesson],
  )
```

- [ ] **Step 6: Overlay all runs in `CourseProgressProvider`**

In `src/features/progress/CourseProgressProvider.tsx`:

Add the import:
```tsx
import { overlayRunProgress } from "@/features/progress/mergeLessonProgress"
```
Pull `runProgressByLesson` from the hook and drop the now-unused `runLessonId`:
```tsx
  const {
    state: runState,
    module: runModule,
    sessionActivity,
    runProgressByLesson,
  } = useLessonRun()
```
Replace the `progressByLesson` memo (lines ~155-158) with:
```tsx
  // Overlay EVERY touched run (not just the active one) so an anonymous learner's
  // earlier completions survive into the catalog / next-lesson derivation.
  const progressByLesson = useMemo<ProgressByLesson>(
    () => overlayRunProgress(server, runProgressByLesson),
    [server, runProgressByLesson],
  )
```
(`runState` and `runModule` stay: they still feed `liveCombo`.)

- [ ] **Step 7: Typecheck + run the affected suites**

Run: `npm run build && npm test -- mergeLessonProgress catalog`
Expected: PASS. (`runState`/`runModule` remain referenced; `runLessonId` is gone. The catalog derivation is unchanged; it now receives a fuller `progressByLesson`.)

- [ ] **Step 8: Refresh the stale e2e comment (no assertion change)**

In `e2e/desktop-smoke.spec.ts` (lines ~162-164), update the comment that says signed-out progress "overlays only the active run" to note it now overlays every touched run, so "next" reflects earlier completions. Leave the generic `getByRole("button", { name: /^Continue to / })` assertion unchanged (it stays valid and now resolves to the real next lesson).

- [ ] **Step 9: Commit**

```bash
git add src/features/progress/mergeLessonProgress.ts src/features/progress/mergeLessonProgress.test.ts src/features/lesson/useLessonRun.tsx src/features/progress/CourseProgressProvider.tsx e2e/desktop-smoke.spec.ts
git commit -m "fix(progress): overlay all in-memory runs so transitions never regress"
```

---

## Task 5: Live AI emulator script + PolyLab banner

**Files:**
- Modify: `package.json`
- Modify: `src/screens/PolyLab.tsx`

- [ ] **Step 1: Add the `emulators:ai` script**

In root `package.json` scripts, add this line after the `gallery` entry:
```json
    "emulators:ai": "npm --prefix functions run build && PATH=\"$(/usr/libexec/java_home -v 21+ 2>/dev/null)/bin:$PATH\" npx -y firebase-tools@latest emulators:start --only auth,firestore,functions --project demo-willow",
```
> Superseded on 2026-07-16 by the provider-neutral gateway migration. Do not use
> the general `OPENAI_API_KEY` setup below for current environments.

This builds the functions to `functions/lib` (which the emulator serves) and starts auth + firestore + functions on the ports in `firebase.json` (5001 for functions). The functions read `OPENAI_API_KEY` from `functions/.secret.local` automatically.

- [ ] **Step 2: Point the PolyLab Live banner at the script**

In `src/screens/PolyLab.tsx`, update the Live-mode `<pre>` block (lines ~252-256) to:
```tsx
        {`printf 'OPENAI_API_KEY="sk-..."\\n' > functions/.secret.local
npm run emulators:ai
# then, in another terminal:
npm run gallery   # or: npm run dev`}
```

- [ ] **Step 3: Typecheck**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add package.json src/screens/PolyLab.tsx
git commit -m "chore(ai): add emulators:ai script; point PolyLab live banner at it"
```

> Manual run (owner, has the key): create `functions/.secret.local` with `OPENAI_API_KEY="sk-..."`, then `npm run emulators:ai` in one terminal and `npm run gallery` in another. The gallery's Features -> Poly AI panel, switched to Live, now calls the real model. Re-run `npm --prefix functions run build` (or use `npm --prefix functions run build:watch`) after editing any function.

---

## Task 6: Full verification + live demo

- [ ] **Step 1: Deterministic sweep (no key required)**

Run each and confirm PASS:
```bash
npm --prefix functions test
npm run build
npm run lint
npm test
npm run test:emulator
```

- [ ] **Step 2: Live teach-back demo (needs the key)**

Start `npm run emulators:ai` (with `functions/.secret.local` set) and `npm run gallery`. In the gallery, open Features -> Poly AI, switch to Live, and in the teach-back panel give a genuinely-correct stacks explanation across one or two turns (for example: "last in first out, you can only take from the top"). Confirm the coverage dots go green and the affirm copy appears. Screenshot to `docs/reference/teachback-live-pass.png`.

- [ ] **Step 3: Live hint demo (needs the key)**

In the gallery, open the Stacks & Queues lesson preset that lands on a construct beat (or play to a construct beat), submit a wrong build, and confirm a real Poly hint replaces the static nudge line (not "Poly is thinking..." stuck, not the authored fallback). Screenshot to `docs/reference/hint-live.png`.

- [ ] **Step 4: Transition check**

Signed out, complete two lessons in a row (Intro, then Stacks & Queues) and confirm the completion CTA and the course path point forward to the next unlocked lesson (Arrays), never back to a finished one.

- [ ] **Step 5: Curate screenshots**

Per `.cursor/rules/use-playwright.mdc`, keep only the reference shots that still document supported behavior; delete any one-off debugging captures.

---

## Self-review checklist

- **Spec coverage:** teach-back too strict (Tasks 1-3: cumulative merge + looser pass + softer P3); live demo (Task 5 script + banner, Task 6 demo); transitions clean (Task 4 overlay-all-runs); hints immediate (already wired; Task 5 makes them live, Task 6 verifies). The label flip (Task 2) matches "it's already called teach back".
- **Type consistency:** `PropScore` (with `verdict`) drives `mergeScores` / `isTeachbackPass` / `pickWeakest`, all consumed in `PolyCheckpoint.submit`. `LessonProgress` ({ counters, currentPart, completed }) drives `mergeLessonProgress` / `overlayRunProgress`; `ProgressByLesson` is the overlay shape on both `useLessonRun` and `CourseProgressProvider`.
- **No behavior regressions in tests:** the two PolyCheckpoint cap/cover tests pass unchanged under the merge; the prompt copy is untouched so the voice test's string assertion holds; only the eyebrow label assertion flips.
- **No placeholders:** every code step is concrete; the only judgement call (which gallery preset lands on a construct beat) is a manual demo step, not code.
- **Open follow-ups (separate plans):** edge-case hint cache pipeline; full Teach-back symbol rename; anonymous carry-up rules fix; voice prompt reframing.
