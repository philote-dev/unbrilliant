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

  it("favors the live run on an exact tie", () => {
    const stored = p({ a: 2 }, "x", false)
    const live = p({ a: 2 }, "y", false)
    expect(mergeLessonProgress(stored, live)).toBe(live)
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

  it("upgrades a partial server lesson when the live run completed it", () => {
    const out = overlayRunProgress(
      { intro: p({ a: 1 }, "mid", false) },
      { intro: p({ a: 2 }, "end", true) },
    )
    expect(out.intro?.completed).toBe(true)
  })
})
