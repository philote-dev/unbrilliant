import { describe, it, expect } from "vitest"
import { RUBRICS, rubricFor, propositionsByIds } from "./rubrics"

describe("rubrics", () => {
  it("exposes a stacks and a queues rubric by concept id", () => {
    expect(rubricFor("stacks")?.conceptId).toBe("stacks")
    expect(rubricFor("queues")?.conceptId).toBe("queues")
    expect(rubricFor("nope")).toBeUndefined()
  })

  it("calibrates stacks and queues to independent order and mechanics propositions", () => {
    expect(rubricFor("stacks")?.propositions.map((proposition) => proposition.id)).toEqual([
      "P1",
      "P2",
    ])
    expect(rubricFor("queues")?.propositions.map((proposition) => proposition.id)).toEqual([
      "P1",
      "P2",
    ])
  })

  it("every proposition in every rubric has at least one non-empty answer token", () => {
    for (const rubric of Object.values(RUBRICS)) {
      expect(rubric.propositions.length).toBeGreaterThanOrEqual(2)
      for (const p of rubric.propositions) {
        const usable = p.answerTokens.filter((t) => t.trim() !== "")
        expect(usable.length, `${rubric.conceptId}/${p.id} needs tokens`).toBeGreaterThan(0)
      }
    }
  })

  it("propositionsByIds returns only the requested propositions, in rubric order", () => {
    const stacks = rubricFor("stacks")!
    const picked = propositionsByIds(stacks, ["P2", "P1"])
    expect(picked.map((p) => p.id)).toEqual(["P1", "P2"])
  })

  it("exposes an arrays rubric with three token-bearing propositions", () => {
    const arrays = rubricFor("arrays")
    expect(arrays?.conceptId).toBe("arrays")
    expect(arrays?.propositions.map((p) => p.id)).toEqual(["P1", "P2", "P3"])
    expect(arrays?.propositions.every((p) => p.answerTokens.length > 0)).toBe(true)
  })
})
