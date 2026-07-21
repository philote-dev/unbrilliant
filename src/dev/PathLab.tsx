import { useState } from "react"

import { cn } from "@/lib/utils"
import {
  derivePathNodes,
  type ProgressByLesson,
  type StructureKind,
} from "@/lessons/catalog"
import { pathLayoutFor } from "@/components/willow/coursePath/registry"
import { withTrialNodes } from "@/trials/coursePath"

/* ==========================================================================
 * Course path layouts — gallery preview (dev only)
 *
 * The real Course-detail screen renders the lesson path in the shape of the
 * CURRENT lesson's data structure. Here we can preview each structure's layout
 * in isolation, with a realistic mix of node states. Structures with no
 * registered layout fall back to the generic alternating path.
 *
 * The sample runs the EXACT production pipeline the app uses
 * (`withTrialNodes(derivePathNodes(progress), ...)`), with the linear unit
 * completed, so the additive "Trial" node shows up right after Linked Lists in
 * its real "available" state. This is the faithful preview of how a Trial
 * appears in the course path.
 * ======================================================================== */

// Linear unit done (intro -> linked-lists), so the Trial unlocks; the rest is
// mid-progress (hash-tables current, the others available/locked by the gate).
const SAMPLE_PROGRESS: ProgressByLesson = Object.fromEntries(
  ["intro", "stacks-and-queues", "arrays", "linked-lists"].map((id) => [
    id,
    { counters: {}, currentPart: "done", completed: true },
  ]),
)

// No Trial completed yet, so it reads "available" (a completed set would render
// it as a done node instead).
const SAMPLE_NODES = withTrialNodes(
  derivePathNodes(SAMPLE_PROGRESS),
  SAMPLE_PROGRESS,
  new Set<string>(),
)

type Pick = StructureKind | "generic"

const KINDS: { id: Pick; label: string }[] = [
  { id: "generic", label: "Generic" },
  { id: "queue", label: "Queue" },
  { id: "array", label: "Array" },
  { id: "linked-list", label: "Linked list" },
  { id: "hash-table", label: "Hash table" },
  { id: "tree", label: "Tree" },
  { id: "heap", label: "Heap" },
  { id: "graph", label: "Graph" },
]

export function PathLab() {
  const [pick, setPick] = useState<Pick>("queue")
  const Layout = pathLayoutFor(pick === "generic" ? undefined : pick)

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">Course path layouts</h1>
        <p className="mt-0.5 text-sm text-neutral-600">
          The seven lessons laid out in each data structure&apos;s shape. The real screen picks the
          current lesson&apos;s structure; here you can preview each. Unregistered structures fall back
          to the generic alternating path.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setPick(k.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              pick === k.id ? "bg-lilac-strong text-white" : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="flex justify-center pb-8">
        <div className="rounded-3xl border border-neutral-300 bg-background p-5 shadow-xl" style={{ width: 360 }}>
          <div className="mx-auto" style={{ width: 320 }}>
            <Layout nodes={SAMPLE_NODES} onSelect={() => {}} />
          </div>
        </div>
      </div>
    </div>
  )
}
