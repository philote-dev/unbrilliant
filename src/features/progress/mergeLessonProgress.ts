import type { LessonProgress } from "@/features/lesson/engine"
import type { ProgressByLesson } from "@/lessons/catalog"

/** Total answered counters for a slice: the tie-breaker among slices with the
 * same completion state. */
function sumCounters(p: LessonProgress): number {
  return Object.values(p.counters).reduce((a, b) => a + b, 0)
}

/** Pick the more-complete of two progress slices for the same lesson: a completed
 * slice always wins (completion is monotonic, never downgraded); among
 * equally-(in)complete slices, more answered counters wins, and an exact tie
 * favors `live` (the freshest in-memory run). */
export function mergeLessonProgress(
  stored: LessonProgress,
  live: LessonProgress,
): LessonProgress {
  if (stored.completed !== live.completed) return stored.completed ? stored : live
  return sumCounters(live) >= sumCounters(stored) ? live : stored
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
