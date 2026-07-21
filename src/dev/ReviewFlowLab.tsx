import { ArrowRight, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { CoursePath, type PathNode } from "@/components/willow/CoursePath"
import { DATA_STRUCTURES_LESSONS } from "@/lessons/catalog"

/* ==========================================================================
 * Review flow (spiky POV) — whole user story, design lab (dev only)
 *
 * The simple story:
 *   1. Home tells you nothing but "you've gotten rusty"; Continue learning
 *      auto-starts the FIRST rusty lesson.
 *   2. If you open the course path yourself, the review track is pastel yellow.
 *
 * Mock data; the real screens wire to useLessonRetention later.
 * ======================================================================== */

const L = DATA_STRUCTURES_LESSONS

/** Mock progress: two early lessons mastered-then-rusty, mid-course in progress. */
const NODES: PathNode[] = [
  { id: L[0].id, name: L[0].name, state: "completed", needsReview: true },
  { id: L[1].id, name: L[1].name, state: "completed", needsReview: true },
  { id: L[2].id, name: L[2].name, state: "completed" },
  { id: L[3].id, name: L[3].name, state: "current" },
  { id: L[4].id, name: L[4].name, state: "available" },
  { id: L[5].id, name: L[5].name, state: "locked" },
  { id: L[6].id, name: L[6].name, state: "locked" },
]

const FRESH_NODES: PathNode[] = NODES.map((n) => ({ ...n, needsReview: false }))

const firstRusty = NODES.find((n) => n.needsReview) ?? null
const rustyCount = NODES.filter((n) => n.needsReview).length

/* ------------------------------- pieces ------------------------------------ */

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-[340px] shrink-0 overflow-hidden rounded-[2.25rem] border border-neutral-300 bg-background shadow-2xl">
      <div className="flex flex-col px-5 pb-6 pt-6">{children}</div>
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-lilac-strong text-xs font-bold text-white">
          {n}
        </span>
        <span className="text-sm font-bold text-neutral-900">{title}</span>
      </div>
      {children}
    </div>
  )
}

/** The rusty home: one cue, and Continue starts the first rusty lesson. */
function RustyHome() {
  return (
    <Phone>
      <p className="text-sm font-medium text-lilac-strong">Welcome back</p>
      <h1 className="mt-1 text-[26px] font-bold leading-tight text-foreground">
        Time for a quick refresher.
      </h1>

      <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3">
        <RotateCcw className="size-5 shrink-0 text-warning-foreground" strokeWidth={2.5} />
        <span className="text-sm font-semibold text-warning-foreground">
          {rustyCount} {rustyCount === 1 ? "lesson has" : "lessons have"} gotten rusty
        </span>
      </div>

      <div className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
        <p className="text-xs font-medium uppercase tracking-wide text-faint">Review first</p>
        <h2 className="mt-0.5 text-xl font-bold text-foreground">{firstRusty?.name}</h2>
        <Button variant="tactile" size="lg" className="mt-4 w-full">
          Continue learning
          <ArrowRight className="size-5" />
        </Button>
      </div>

      <button
        type="button"
        className="mt-4 self-center text-sm font-medium text-lilac-strong hover:underline"
      >
        View full path
      </button>
    </Phone>
  )
}

/** The fresh home, for contrast: normal "up next", no rusty cue. */
function FreshHome() {
  return (
    <Phone>
      <p className="text-sm font-medium text-lilac-strong">Welcome back</p>
      <h1 className="mt-1 text-[26px] font-bold leading-tight text-foreground">
        Pick up where you left off.
      </h1>
      <div className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
        <p className="text-xs font-medium uppercase tracking-wide text-faint">Up next</p>
        <h2 className="mt-0.5 text-xl font-bold text-foreground">Hash Tables</h2>
        <Button variant="tactile" size="lg" className="mt-4 w-full">
          Continue learning
          <ArrowRight className="size-5" />
        </Button>
      </div>
    </Phone>
  )
}

function PathCard({ nodes, caption }: { nodes: PathNode[]; caption: string }) {
  return (
    <div className="flex w-[340px] shrink-0 flex-col items-center gap-3">
      <div className="w-full rounded-[2.25rem] border border-neutral-300 bg-background p-5 shadow-2xl">
        <p className="mb-3 text-center text-xs font-medium uppercase tracking-wide text-faint">
          Data Structures
        </p>
        <div className="mx-auto" style={{ width: 280 }}>
          <CoursePath nodes={nodes} onSelect={() => {}} />
        </div>
      </div>
      <p className="max-w-[300px] text-center text-xs text-neutral-500">{caption}</p>
    </div>
  )
}

/* -------------------------------- the lab ---------------------------------- */

export function ReviewFlowLab() {
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">Review flow (spiky POV)</h1>
        <p className="mt-0.5 max-w-2xl text-sm text-neutral-600">
          The whole user story when skills have decayed. Home says only that
          you&apos;ve gotten rusty and sends Continue straight to the first rusty
          lesson; the course path is where the full review track shows, in pastel
          yellow. Toggle the theme (top bar) to check dark.
        </p>
      </div>

      <div className="flex flex-wrap gap-8">
        <Step n={1} title="Home: you've gotten rusty">
          <RustyHome />
          <p className="max-w-[300px] text-xs text-neutral-500">
            One calm cue, nothing more. &ldquo;Continue learning&rdquo; auto-starts the
            first rusty lesson (<span className="font-semibold">{firstRusty?.name}</span>),
            so review just happens.
          </p>
        </Step>

        <Step n={2} title="Course path: the review track">
          <PathCard
            nodes={NODES}
            caption="Open the path and the lessons needing review glow pastel yellow with a review icon; completion and unlocks are untouched."
          />
        </Step>

        <Step n={3} title="For contrast: all fresh">
          <div className="flex flex-wrap gap-6">
            <FreshHome />
            <PathCard nodes={FRESH_NODES} caption="No rust: the path reads in the usual lilac, Continue goes to the next lesson." />
          </div>
        </Step>
      </div>
    </div>
  )
}
