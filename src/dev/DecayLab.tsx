import { useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

/* ==========================================================================
 * Deprogression (spiky POV) — brainstorming lab (dev only)
 *
 * A throwaway visual aid for designing the "inactivity = deprogression" feature.
 * Nothing here is wired to the real engine/progress; it just renders the
 * forgetting-curve concept and the open design decisions so we can pick a
 * direction before writing the spec. Decided questions collapse to a summary
 * line; the live question shows its options.
 * ======================================================================== */

/* ------------------------------ forgetting curve --------------------------- */

const PLOT = { x0: 56, x1: 500, y0: 16, y1: 186, days: 30 }
const yFor = (r: number) => PLOT.y0 + (1 - r) * (PLOT.y1 - PLOT.y0)
const xFor = (t: number) => PLOT.x0 + (t / PLOT.days) * (PLOT.x1 - PLOT.x0)

function curvePath(stability: number): string {
  const steps = 64
  let d = ""
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * PLOT.days
    const r = Math.exp(-t / stability)
    d += `${i === 0 ? "M" : "L"}${xFor(t).toFixed(1)},${yFor(r).toFixed(1)} `
  }
  return d.trim()
}

const BANDS = [
  { from: 0.8, to: 1.0, fill: "rgba(34,197,94,0.16)", label: "fresh" },
  { from: 0.5, to: 0.8, fill: "rgba(234,179,8,0.18)", label: "fading" },
  { from: 0.2, to: 0.5, fill: "rgba(249,115,22,0.18)", label: "rusty \u2192 needs review" },
  { from: 0.0, to: 0.2, fill: "rgba(239,68,68,0.18)", label: "lost" },
]

function ForgettingCurve() {
  return (
    <svg viewBox="0 0 520 212" width="100%" style={{ maxWidth: 620 }} role="img"
      aria-label="Ebbinghaus forgetting curve with retention bands">
      {BANDS.map((b) => (
        <g key={b.label}>
          <rect x={PLOT.x0} y={yFor(b.to)} width={PLOT.x1 - PLOT.x0}
            height={yFor(b.from) - yFor(b.to)} fill={b.fill} />
          <text x={PLOT.x0 + 6} y={yFor(b.to) + 13} fontSize="10.5" fill="#64748b">{b.label}</text>
        </g>
      ))}
      <line x1={PLOT.x0} y1={PLOT.y0} x2={PLOT.x0} y2={PLOT.y1} stroke="#cbd5e1" />
      <line x1={PLOT.x0} y1={PLOT.y1} x2={PLOT.x1} y2={PLOT.y1} stroke="#cbd5e1" />
      <text x="14" y={PLOT.y0 + 9} fontSize="10.5" fill="#94a3b8">100%</text>
      <text x="22" y={PLOT.y1} fontSize="10.5" fill="#94a3b8">0%</text>
      <text x={PLOT.x0} y={PLOT.y1 + 20} fontSize="10.5" fill="#94a3b8">last practiced</text>
      <text x={PLOT.x1 - 92} y={PLOT.y1 + 20} fontSize="10.5" fill="#94a3b8">days inactive &#8594;</text>
      <path d={curvePath(9)} fill="none" stroke="#8b7cf6" strokeWidth="2.75" strokeLinejoin="round" />
      <circle cx={xFor(0)} cy={yFor(1)} r="3.5" fill="#8b7cf6" />
    </svg>
  )
}

/* -------------------- spaced reinforcement (the spiky staircase) ------------ */

const RT = { x0: 52, x1: 506, y0: 18, y1: 168, days: 40 }
const rx = (t: number) => RT.x0 + (t / RT.days) * (RT.x1 - RT.x0)
const ry = (r: number) => RT.y0 + (1 - r) * (RT.y1 - RT.y0)

const SEGMENTS = [
  { t0: 0, S: 3 },
  { t0: 1.6, S: 7 },
  { t0: 5.2, S: 16 },
  { t0: 13.4, S: 34 },
]
const REVIEWS = [1.6, 5.2, 13.4]

function staircasePath(): string {
  let d = ""
  SEGMENTS.forEach((seg, i) => {
    const tEnd = i < SEGMENTS.length - 1 ? SEGMENTS[i + 1].t0 : RT.days
    const steps = 24
    for (let k = 0; k <= steps; k++) {
      const t = seg.t0 + (k / steps) * (tEnd - seg.t0)
      const r = Math.exp(-(t - seg.t0) / seg.S)
      d += `${d === "" ? "M" : "L"}${rx(t).toFixed(1)},${ry(r).toFixed(1)} `
    }
    if (i < SEGMENTS.length - 1) d += `L${rx(tEnd).toFixed(1)},${ry(1).toFixed(1)} `
  })
  return d.trim()
}

function neverPath(): string {
  const steps = 56
  let d = ""
  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * RT.days
    const r = Math.exp(-t / 3)
    d += `${k === 0 ? "M" : "L"}${rx(t).toFixed(1)},${ry(r).toFixed(1)} `
  }
  return d.trim()
}

function SpacedCurve() {
  return (
    <svg viewBox="0 0 524 196" width="100%" style={{ maxWidth: 640 }} role="img"
      aria-label="Spaced reinforcement staircase: each return flattens the next forgetting curve">
      <line x1={RT.x0} y1={ry(0.6)} x2={RT.x1} y2={ry(0.6)} stroke="#94a3b8" strokeDasharray="2 4" strokeWidth="1" />
      <text x={RT.x1 - 122} y={ry(0.6) - 4} fontSize="10" fill="#94a3b8">best time to return</text>
      <line x1={RT.x0} y1={RT.y0} x2={RT.x0} y2={RT.y1} stroke="#cbd5e1" />
      <line x1={RT.x0} y1={RT.y1} x2={RT.x1} y2={RT.y1} stroke="#cbd5e1" />
      <text x="10" y={RT.y0 + 9} fontSize="10" fill="#94a3b8">100%</text>
      <text x="18" y={RT.y1} fontSize="10" fill="#94a3b8">0%</text>
      <path d={neverPath()} fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="4 4" />
      <path d={staircasePath()} fill="none" stroke="#8b7cf6" strokeWidth="2.75" strokeLinejoin="round" strokeLinecap="round" />
      {REVIEWS.map((t) => (
        <g key={t}>
          <line x1={rx(t)} y1={ry(0.6)} x2={rx(t)} y2={RT.y1} stroke="#c7b9ff" strokeDasharray="2 3" strokeWidth="1" />
          <circle cx={rx(t)} cy={ry(0.6)} r="3" fill="#8b7cf6" />
          <text x={rx(t)} y={RT.y1 + 13} fontSize="9.5" fill="#94a3b8" textAnchor="middle">day {Math.round(t)}</text>
        </g>
      ))}
      <text x={rx(20)} y={RT.y1 + 13} fontSize="9.5" fill="#94a3b8">gaps widen as strength grows &#8594;</text>
    </svg>
  )
}

/* ------------------------------- retention bar ----------------------------- */

function toneFor(pct: number): string {
  if (pct >= 80) return "rgba(34,197,94,0.95)"
  if (pct >= 50) return "rgba(234,179,8,0.95)"
  if (pct >= 20) return "rgba(249,115,22,0.95)"
  return "rgba(239,68,68,0.95)"
}

function RetentionBar({ label, pct, strong }: { label: string; pct: number; strong?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className={cn("text-neutral-700", strong ? "font-bold" : "font-medium")}>{label}</span>
        <span className="flex items-center gap-1.5 tabular-nums text-neutral-500">
          {pct < 50 && (
            <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-orange-700">
              needs review
            </span>
          )}
          {pct}%
        </span>
      </div>
      <div className={cn("w-full overflow-hidden rounded-full bg-neutral-200", strong ? "h-2.5" : "h-2")}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: toneFor(pct) }} />
      </div>
    </div>
  )
}

/* ----------------------------- decided summary ----------------------------- */

function DecidedSummary({ n, title, choice }: { n: number; title: string; choice: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white">
        {"\u2713"}
      </span>
      <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Decision {n}</span>
      <span className="text-sm text-neutral-600">{title}</span>
      <span className="ml-auto text-sm font-bold text-neutral-900">{choice}</span>
    </div>
  )
}

/* --------------------------------- option card ----------------------------- */

function OptionCard({
  id, title, recommended, body, children, selected, onSelect,
}: {
  id: string
  title: string
  recommended?: boolean
  body: string
  children?: ReactNode
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className={cn(
        "flex w-full flex-col gap-3 rounded-2xl border bg-white p-4 text-left transition-colors",
        selected ? "border-lilac-strong ring-2 ring-lilac-strong/40" : "border-neutral-200 hover:border-neutral-300",
      )}>
      <div className="flex items-center gap-2">
        <span className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold uppercase",
          selected ? "bg-lilac-strong text-white" : "bg-neutral-200 text-neutral-600",
        )}>
          {id}
        </span>
        <span className="text-sm font-bold text-neutral-900">{title}</span>
        {recommended && (
          <span className="rounded-full bg-lilac-strong/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lilac-strong">
            Recommended
          </span>
        )}
      </div>
      <p className="text-xs leading-relaxed text-neutral-600">{body}</p>
      {children}
    </button>
  )
}

/* ------------------------------ alignment banner --------------------------- */

function AlignmentBanner() {
  return (
    <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
      <span className="text-sm">{"\u{1F517}"}</span>
      <p className="text-xs leading-relaxed text-sky-900">
        <span className="font-bold">Aligned with the retrieval chat.</span> The
        per-concept memory state (a derived <code>strength</code> 0&ndash;1 per
        sub-skill) is owned by the spaced-repetition substrate. Deprogression does
        not store its own timestamps on <code>LessonProgress</code>; it{" "}
        <span className="font-semibold">derives a per-lesson view</span> from those
        concept strengths and adds the soft &ldquo;needs review&rdquo; surfacing.
      </p>
    </div>
  )
}

/* --------------------------- decision 4: aggregation ----------------------- */

const CONCEPTS = [
  { label: "Pop (LIFO)", s: 0.30, weight: 0.4 },
  { label: "Dequeue (FIFO)", s: 0.62, weight: 0.25 },
  { label: "Classify stack/queue", s: 0.48, weight: 0.35 },
]
const pct = (x: number) => Math.round(x * 100)
const minS = Math.min(...CONCEPTS.map((c) => c.s))
const meanS = CONCEPTS.reduce((a, c) => a + c.s, 0) / CONCEPTS.length
const weightedS =
  CONCEPTS.reduce((a, c) => a + c.s * c.weight, 0) /
  CONCEPTS.reduce((a, c) => a + c.weight, 0)

/* --------------------------------- the lab -------------------------------- */

type Agg = "min" | "mean" | "weighted"

export function DecayLab() {
  const [agg, setAgg] = useState<Agg>("min")

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">Deprogression (spiky POV)</h1>
        <p className="mt-0.5 max-w-2xl text-sm text-neutral-600">
          Memory follows a forgetting curve: retention falls the longer you go
          without practice. &ldquo;Spiky POV&rdquo; surfaces that decay so a learner
          returns <em>before</em> the catastrophic drop, instead of leaning on a
          Duolingo-style daily streak. Brainstorming aid only.
        </p>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <div className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="text-sm font-bold text-neutral-900">The forgetting curve</span>
          <p className="text-xs leading-relaxed text-neutral-500">
            <code>R = e^(-t / S)</code>: longer gap (t) = lower recall; higher strength
            (S) flattens it. Bands = how we label a lesson&apos;s state.
          </p>
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3"><ForgettingCurve /></div>
        </div>
        <div className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="text-sm font-bold text-neutral-900">Spaced reinforcement (the spiky part)</span>
          <p className="text-xs leading-relaxed text-neutral-500">
            Each well-timed return resets retention and flattens the next drop, so safe
            gaps widen. Dashed = if you never return.
          </p>
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3"><SpacedCurve /></div>
        </div>
      </div>

      <AlignmentBanner />

      <DecidedSummary n={1} title="How much decay changes progress" choice={"B \u00b7 Soft deprogression"} />
      <DecidedSummary n={2} title="What we surface" choice="Per lesson (derived)" />
      <DecidedSummary n={3} title="How strength is earned" choice="Spaced reinforcement" />
      <DecidedSummary n={4} title="Per-lesson aggregation" choice="Weakest link (min)" />

      <div className="flex flex-col gap-3">
        <div>
          <span className="text-sm font-bold text-neutral-900">
            Decision 4 (decided) &middot; How a lesson&apos;s retention comes from its concepts
          </span>
          <p className="mt-0.5 max-w-2xl text-xs text-neutral-500">
            Decided: <strong>A, weakest link (min)</strong>. For reference, the three
            rules on the same inputs; the winner is highlighted.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="text-xs font-bold text-neutral-900">Stacks &amp; Queues &middot; concept strengths (from the substrate)</span>
          {CONCEPTS.map((c) => (
            <RetentionBar key={c.label} label={c.label} pct={pct(c.s)} />
          ))}
        </div>

        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          <OptionCard
            id="a"
            title="Weakest link (min)"
            recommended
            body="Lesson retention = the rustiest load-bearing concept. One rotted core skill flags the lesson. Matches 'target the info that carries the learning' and never hides a dead concept."
            selected={agg === "min"}
            onSelect={() => setAgg("min")}
          >
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <RetentionBar label="Lesson retention" pct={pct(minS)} strong />
            </div>
          </OptionCard>
          <OptionCard
            id="b"
            title="Average (mean)"
            body="Mean of the concept strengths. Smooth and forgiving, but a fresh majority can mask one rotted core concept, so 'needs review' may fire late."
            selected={agg === "mean"}
            onSelect={() => setAgg("mean")}
          >
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <RetentionBar label="Lesson retention" pct={pct(meanS)} strong />
            </div>
          </OptionCard>
          <OptionCard
            id="c"
            title="Importance-weighted"
            body="Weighted mean (load-bearing concepts count more). Most tunable, but needs a hand-authored weight per concept, more authoring up front."
            selected={agg === "weighted"}
            onSelect={() => setAgg("weighted")}
          >
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <RetentionBar label="Lesson retention" pct={pct(weightedS)} strong />
            </div>
          </OptionCard>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3">
        <p className="max-w-2xl text-xs leading-relaxed text-neutral-600">
          <span className="font-bold text-neutral-900">All four decisions are in.</span>{" "}
          Next: consolidate into a design spec under <code>docs/plans/specs/</code> and
          review. Deprogression stays a pure, read-side view over the shared per-concept
          strength: weakest-link retention per lesson, a soft &ldquo;needs review&rdquo;
          flag past the rusty band, no relocking, and no parallel timestamps.
        </p>
      </div>
    </div>
  )
}
