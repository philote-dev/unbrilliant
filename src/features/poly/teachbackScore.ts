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

/**
 * Stacks and queues need both independent dimensions: the removal order and the
 * access mechanism that creates it. Other concepts retain the two-of-three
 * confidence threshold. Empty scores never pass, and the checkpoint remains
 * non-gating either way.
 */
export function isTeachbackPass(conceptId: string, scores: PropScore[]): boolean {
  if (scores.length === 0) return false
  if (conceptId === "stacks" || conceptId === "queues") {
    const covered = new Set(
      scores.filter((score) => score.verdict === "covered").map((score) => score.id),
    )
    return covered.has("P1") && covered.has("P2")
  }
  const covered = scores.filter((sc) => sc.verdict === "covered").length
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
