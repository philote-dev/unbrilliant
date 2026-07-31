import { useMemo, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import { AuthProvider } from "@/lib/auth"
import { ConceptReviewProvider } from "@/features/progress/ConceptReviewProvider"
import { RetrievalDrill } from "@/features/retrieval/RetrievalDrill"
import { ITEM_PROVIDERS } from "@/features/retrieval/itemProvider"
import {
  applyReview,
  GAP_LADDER_MS,
  MAX_LEVEL,
  newReview,
  strength,
  type ConceptReview,
} from "@/features/progress/conceptReview"

/* ==========================================================================
 * Spaced-repetition retrieval (Type 1) - live demo lab (dev only)
 *
 * This renders the ACTUAL shipped components, not a mock:
 *   - the real <RetrievalDrill/> fed by the real ITEM_PROVIDERS, and
 *   - the real scheduler functions (applyReview / strength / GAP_LADDER_MS).
 * Retrieval re-tests an INDIVIDUAL skill you've already covered, spaced over time.
 * ======================================================================== */

const DAY = 86_400_000
const fmtDays = (ms: number) => {
  const d = Math.max(0, Math.round(ms / DAY))
  return d === 1 ? "1 day" : `${d} days`
}

const CONCEPT = "stacks-and-queues:classify"

/* ----------------------- panel 1: the real drill --------------------------- */

function DrillPanel() {
  const [runId, setRunId] = useState(0)
  const [done, setDone] = useState(false)

  // Real items, straight from the shipped item providers (varied per run).
  const items = useMemo(
    () => [
      ITEM_PROVIDERS["stacks-and-queues:classify"](1000 + runId, runId),
      ITEM_PROVIDERS["stacks-and-queues:stackPredict"](2000 + runId, runId),
      ITEM_PROVIDERS["stacks-and-queues:queuePredict"](3000 + runId, runId),
    ],
    [runId],
  )

  const replay = () => {
    setDone(false)
    setRunId((n) => n + 1)
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <span className="text-3xl">{"\u2705"}</span>
        <p className="max-w-xs text-sm text-neutral-600">
          Warm-up complete. In the app the learner now drops straight into the
          lesson they opened. The drill never blocks the lesson.
        </p>
        <button
          type="button"
          onClick={replay}
          className="rounded-full bg-lilac-strong px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Replay the warm-up
        </button>
      </div>
    )
  }

  // Override the drill's full-screen layout (min-h-svh + centering) so the real
  // component sits at natural height inside the gallery card.
  return (
    <div className="retrieval-drill-frame overflow-hidden rounded-[2rem] border border-neutral-300 bg-background p-2 shadow-inner">
      {/* The shipped drill is full-screen (min-h-svh, vertically centered). Collapse
          that to natural height so the real component sits cleanly in the card. */}
      <style>{`.retrieval-drill-frame [class~="min-h-svh"]{min-height:0!important;justify-content:flex-start!important}`}</style>
      <AuthProvider>
        <ConceptReviewProvider>
          <RetrievalDrill
            key={runId}
            items={items}
            fromLessonName="Stacks & Queues"
            toLessonName="Arrays"
            onDone={() => setDone(true)}
          />
        </ConceptReviewProvider>
      </AuthProvider>
    </div>
  )
}

/* -------------------- panel 2: the real spacing scheduler ------------------ */

function LadderPanel() {
  const [row, setRow] = useState<ConceptReview>(() => newReview(CONCEPT, 0))
  const [now, setNow] = useState(0)

  const due = now >= row.dueAt
  const graduated = row.level >= MAX_LEVEL
  const s = strength(row, now) // real derived retrievability

  const spacedCorrect = () => {
    const at = row.dueAt // exactly due => a genuine spaced rep => promotes
    setRow(applyReview(row, { correct: true, at }))
    setNow(at)
  }
  const wrong = () => {
    const at = Math.max(now, row.lastSeenAt) + 1000
    setRow(applyReview(row, { correct: false, at }))
    setNow(at)
  }
  const fastForward = () => setNow(row.dueAt) // jump to its due date to see decay
  const reset = () => {
    setRow(newReview(CONCEPT, 0))
    setNow(0)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-neutral-500">
        Live calls to <code>applyReview()</code> / <code>strength()</code> from{" "}
        <code>conceptReview.ts</code>. A genuinely spaced correct answer promotes the
        concept (its next gap grows); a wrong answer keeps the rung but resets the
        mastery streak (slowed, never demoted); massed repeats do not inflate it.
      </p>

      <div className="flex flex-col gap-1.5">
        {GAP_LADDER_MS.map((d, i) => {
          const reached = row.level > i
          const current = row.level === i
          return (
            <div
              key={i}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors",
                current
                  ? "border-lilac-strong bg-lilac-strong/10"
                  : reached
                    ? "border-emerald-200 bg-emerald-50"
                    : "border-neutral-200 bg-white",
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                  current
                    ? "bg-lilac-strong text-white"
                    : reached
                      ? "bg-emerald-500 text-white"
                      : "bg-neutral-200 text-neutral-500",
                )}
              >
                {i + 1}
              </span>
              <span className="text-sm font-medium text-neutral-700">
                review after {fmtDays(d)}
              </span>
              {current && !graduated && (
                <span className="ml-auto text-[11px] font-semibold uppercase tracking-wide text-lilac-strong">
                  here now
                </span>
              )}
            </div>
          )
        })}
        <div
          className={cn(
            "flex items-center gap-3 rounded-lg border px-3 py-2",
            graduated ? "border-emerald-400 bg-emerald-50" : "border-dashed border-neutral-200",
          )}
        >
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
              graduated ? "bg-emerald-500 text-white" : "bg-neutral-100 text-neutral-400",
            )}
          >
            {"\u2605"}
          </span>
          <span
            className={cn(
              "text-sm font-medium",
              graduated ? "text-emerald-800" : "text-neutral-400",
            )}
          >
            graduated (mastered for now)
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg bg-neutral-100 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs text-neutral-500">Strength now (retrievability)</span>
          <span className="text-sm font-semibold tabular-nums text-neutral-800">
            {Math.round(s * 100)}%
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200">
          <div
            className="h-full rounded-full bg-lilac-strong transition-[width]"
            style={{ width: `${Math.round(s * 100)}%` }}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-neutral-500">Status</span>
          <span className="text-sm font-semibold text-neutral-800">
            {graduated
              ? "graduated"
              : due
                ? "due for review now"
                : `next review in ${fmtDays(row.dueAt - now)}`}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-neutral-500">Mastery streak (toward next rung)</span>
          <span className="text-sm font-semibold tabular-nums text-neutral-800">
            {row.correctStreak}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={spacedCorrect}
          className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Spaced correct {"\u2192"} promote
        </button>
        <button
          type="button"
          onClick={wrong}
          className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Wrong {"\u2192"} keep rung, reset streak
        </button>
        <button
          type="button"
          onClick={fastForward}
          className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50"
        >
          Fast-forward to due {"\u23e9"}
        </button>
        <button
          type="button"
          onClick={reset}
          className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50"
        >
          Reset
        </button>
      </div>
    </div>
  )
}

/* -------------------------------- the lab --------------------------------- */

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-5">
      <span className="text-sm font-bold text-neutral-900">{title}</span>
      {children}
    </div>
  )
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2 text-xs leading-relaxed text-neutral-600">
      <span className="mt-1 size-1.5 shrink-0 rounded-full bg-lilac-strong" />
      <span>{children}</span>
    </li>
  )
}

export function RetrievalLab() {
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">
          Spaced-repetition retrieval (Type 1)
        </h1>
        <p className="mt-0.5 max-w-2xl text-sm text-neutral-600">
          Re-tests an <strong>individual skill you have already covered</strong>,
          spaced out over time, as a short warm-up before your next lesson. This lab
          runs the actual shipped components, not a mock.
        </p>
      </div>

      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}
      >
        <Card title="The warm-up drill (the real component)">
          <DrillPanel />
          <p className="text-[11px] leading-relaxed text-neutral-400">
            This is <code>src/features/retrieval/RetrievalDrill.tsx</code> fed by the
            real <code>ITEM_PROVIDERS</code>. Mandatory to attempt, non-blocking: a
            wrong answer still reveals the idea and lets you continue.
          </p>
        </Card>

        <Card title="The spacing scheduler (the real engine)">
          <LadderPanel />
        </Card>
      </div>

      <Card title="How to use this demo">
        <ul className="flex flex-col gap-2">
          <Bullet>
            <strong>Drill:</strong> tap an option, then <strong>Check</strong>. Wrong
            once nudges (retry); wrong twice reveals the answer. <strong>Continue /
            Next</strong> moves through three already-covered skills (classify,
            stack-predict, queue-predict).
          </Bullet>
          <Bullet>
            <strong>Scheduler:</strong> <strong>Spaced correct</strong> promotes the
            concept up the ladder (next review grows 1 {"\u2192"} 3 {"\u2192"} 7{" "}
            {"\u2192"} 21 days, then graduates); a <strong>Wrong</strong> keeps the rung
            but resets the mastery streak (slowed, never demoted); <strong>Fast-forward
            to due</strong> shows strength decaying to ~50% by the review date.
          </Bullet>
          <Bullet>
            In the app this is signed-in only, fires at lesson entry when a
            completed-lesson skill is due, and shows one skill per warm-up.
          </Bullet>
        </ul>
      </Card>
    </div>
  )
}
