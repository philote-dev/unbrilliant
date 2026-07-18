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

/**
 * A conservative acceptance floor for obvious, complete explanations. This
 * keeps a model's occasional false negative from turning a confidence check
 * into a needless corrective loop. Ambiguous wording still goes to the model.
 */
export function hasClearCoreExplanation(conceptId: string, explanation: string): boolean {
  const text = explanation.toLowerCase()
  if (conceptId === "stacks") {
    const namesRecent = /\b(newest|most recent|last)\b/.test(text)
    const namesAccessible = /\b(top|surface|reachable|reach)\b/.test(text)
    const namesRemovalOrder = /\b(first|before|next)\b/.test(text)
    return namesRecent && namesAccessible && namesRemovalOrder
  }
  if (conceptId === "queues") {
    const namesArrival = /\b(join|enter|arrive)\w*/.test(text)
    const namesBothEnds = /\b(back|rear|end)\b/.test(text) && /\b(front|other end)\b/.test(text)
    const namesDepartureOrder = /\b(first|longest waiting|oldest|served)\b/.test(text)
    return namesArrival && namesBothEnds && namesDepartureOrder
  }
  if (conceptId === "arrays") {
    const namesFull = /\b(full|no room|no space|out of space)\b/.test(text)
    const namesGrowth = /\b(bigger|double|grow|more space)\b/.test(text)
    const namesCopyCost = /\b(copy|move|shift)\w*/.test(text)
    return namesFull && namesGrowth && namesCopyCost
  }
  return false
}

/** The next gap to probe: the first missing, else the first partial, else none. */
export function pickWeakest(scores: PropScore[]): string | null {
  return (
    scores.find((sc) => sc.verdict === "missing")?.id ??
    scores.find((sc) => sc.verdict === "partial")?.id ??
    null
  )
}
