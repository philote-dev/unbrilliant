import { ArrowRight, ChevronRight } from "lucide-react"

import { DATA_STRUCTURES_LESSONS } from "@/lessons/catalog"
import { MetricCard } from "@/components/willow/progress/MetricCard"
import { Ring } from "@/components/willow/progress/Ring"

/* ==========================================================================
 * Progress metrics + home "fallen behind" indicator — design lab (dev only)
 *
 * The retention-aware half of the Progress page, plus the single home/dashboard
 * cue that you've slipped. All driven by the decay model we already shipped:
 *   currentMastery = earnedMastery * retention   (decayed, shown)
 *   needsReview    = retention < 0.5             (the rusty band)
 * Mock data here; wires to the real selectors (useLessonRetention) later.
 * ======================================================================== */

interface LessonRow {
  id: string
  name: string
  mastery: number // 0..1 earned (peak)
  retention: number | null // 0..1 current; null = not started
}

const REVIEW_THRESHOLD = 0.5
const currentMastery = (earned: number, retention: number | null) =>
  retention == null ? earned : earned * retention
const isRusty = (r: number | null) => r != null && r < REVIEW_THRESHOLD

/** Average decayed mastery across started lessons (0..1). */
function overallMastery(rows: LessonRow[]): number {
  const started = rows.filter((r) => r.retention != null)
  if (started.length === 0) return 0
  const sum = started.reduce((a, r) => a + currentMastery(r.mastery, r.retention), 0)
  return sum / started.length
}

function reviewList(rows: LessonRow[]): LessonRow[] {
  return rows.filter((r) => isRusty(r.retention) && r.mastery > 0)
}

/* ------------------------------- the tiles --------------------------------- */

function OverallMasteryTile({ rows }: { rows: LessonRow[] }) {
  const pct = Math.round(overallMastery(rows) * 100)
  const n = reviewList(rows).length

  return (
    <MetricCard>
      <div className="flex flex-col items-center gap-3">
        <Ring value={pct} max={100}>
          <span className="text-xl font-bold tabular-nums text-foreground">{pct}%</span>
        </Ring>
        <span className="text-sm font-medium text-muted-foreground">Overall mastery</span>
        {n > 0 ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-warning-foreground">
            <span className="size-1.5 rounded-full bg-amber-500" />
            {n} {n === 1 ? "lesson needs" : "lessons need"} review
          </span>
        ) : (
          <span className="text-xs font-medium text-faint">All fresh</span>
        )}
      </div>
    </MetricCard>
  )
}

function MasteryRow({ row }: { row: LessonRow }) {
  const started = row.retention != null
  const rusty = isRusty(row.retention)
  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 truncate text-sm text-foreground">{row.name}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-lilac-strong"
          style={{
            width: `${Math.round(row.mastery * 100)}%`,
            opacity: started ? 0.35 + (row.retention as number) * 0.65 : 0.25,
          }}
        />
      </div>
      <span className="flex w-24 shrink-0 justify-end">
        {!started ? (
          <span className="text-xs text-faint">Locked</span>
        ) : rusty ? (
          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning-foreground">
            Needs review
          </span>
        ) : (
          <span className="text-xs tabular-nums text-muted-foreground">
            {Math.round((row.retention as number) * 100)}%
          </span>
        )}
      </span>
    </div>
  )
}

function MasteryByLessonTile({ rows }: { rows: LessonRow[] }) {
  return (
    <MetricCard title="Mastery by lesson">
      <div className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <MasteryRow key={r.id} row={r} />
        ))}
      </div>
    </MetricCard>
  )
}

/* ----------------------- home "fallen behind" indicator -------------------- */

/**
 * The single retention cue on the home dashboard: shown only when something has
 * gone rusty, calm (amber, never the red fail tone), and tappable straight to
 * the Progress page. Returns null when nothing needs review, so home stays clean.
 */
function FallenBehindIndicator({
  count,
  onReview,
}: {
  count: number
  onReview?: () => void
}) {
  if (count <= 0) return null
  return (
    <button
      type="button"
      onClick={onReview}
      className="group flex w-full items-center gap-3 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-left transition-colors hover:bg-warning-soft/80"
    >
      <span className="relative flex size-2.5 shrink-0">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-60" />
        <span className="relative inline-flex size-2.5 rounded-full bg-amber-500" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-warning-foreground">
          {count} {count === 1 ? "lesson is" : "lessons are"} getting rusty
        </span>
        <span className="block text-xs text-warning-foreground/80">
          A quick review keeps your mastery from fading.
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-warning-foreground/70 transition-transform group-hover:translate-x-0.5" />
    </button>
  )
}

/* ------------------------------- mock data --------------------------------- */

const NAMES = DATA_STRUCTURES_LESSONS.map((l) => l.name)
const IDS = DATA_STRUCTURES_LESSONS.map((l) => l.id)
const make = (v: [number, number | null][]): LessonRow[] =>
  IDS.map((id, i) => ({ id, name: NAMES[i], mastery: v[i]?.[0] ?? 0, retention: v[i]?.[1] ?? null }))

const BEHIND = make([
  [1, 0.22], [1, 0.35], [1, 0.78], [1, 0.18], [1, 0.6], [0.8, 0.3], [0.6, 0.7],
])
const FRESH = make([
  [1, 0.95], [1, 0.9], [1, 0.92], [1, 0.85], [0.8, 0.82], [0.5, 0.8], [0, null],
])

/* --------------------------------- the lab --------------------------------- */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-bold text-neutral-900">{title}</span>
      {children}
    </div>
  )
}

export function ProgressMetricsLab() {
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">Progress metrics + home cue</h1>
        <p className="mt-0.5 max-w-2xl text-sm text-neutral-600">
          The retention-aware metrics for the Progress page and the single &ldquo;fallen
          behind&rdquo; indicator for home. Shown mastery decays with inactivity
          (<code>earned x retention</code>); a lesson past the rusty band flags for review.
          Toggle the theme (top bar) to check dark.
        </p>
      </div>

      <Section title="Metric tiles (left: fallen behind · right: fresh)">
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          <div className="w-full bg-background p-4">
            <div className="flex flex-col gap-4">
              <OverallMasteryTile rows={BEHIND} />
              <MasteryByLessonTile rows={BEHIND} />
            </div>
          </div>
          <div className="w-full bg-background p-4">
            <div className="flex flex-col gap-4">
              <OverallMasteryTile rows={FRESH} />
              <MasteryByLessonTile rows={FRESH} />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Home indicator (only appears when something is rusty)">
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
          <div className="flex flex-col gap-3 rounded-2xl bg-background p-4">
            <span className="text-xs font-medium text-faint">Standalone</span>
            <FallenBehindIndicator count={reviewList(BEHIND).length} />
            <span className="text-xs font-medium text-faint">Nothing rusty (renders nothing)</span>
            <div className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-faint">
              <FallenBehindIndicator count={0} />
              (hidden)
            </div>
          </div>

          {/* mock home context so placement is legible */}
          <div className="flex flex-col gap-2 rounded-2xl bg-background p-5">
            <span className="text-xs font-medium text-faint">In context: home dashboard</span>
            <p className="text-sm font-medium text-lilac-strong">Welcome back</p>
            <h2 className="text-2xl font-bold leading-tight text-foreground">
              Pick up where you left off.
            </h2>
            <div className="mt-2">
              <FallenBehindIndicator count={reviewList(BEHIND).length} />
            </div>
            <div className="mt-2 rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-faint">Data Structures</p>
                <span className="text-xs font-medium text-lilac-strong">57%</span>
              </div>
              <p className="mt-5 text-xs font-medium uppercase tracking-wide text-faint">Up next</p>
              <h3 className="mt-0.5 text-xl font-bold text-foreground">Hash Tables</h3>
              <div className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-lilac-strong py-3 text-sm font-semibold text-white">
                Continue learning <ArrowRight className="size-5" />
              </div>
            </div>
          </div>
        </div>
      </Section>
    </div>
  )
}
