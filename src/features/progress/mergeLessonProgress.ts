import type { LessonProgress } from "@/features/lesson/engine"
import type { ProgressByLesson } from "@/lessons/catalog"

/** A monotone score so the more-complete slice wins a merge: a completed lesson
 * always beats an unfinished one; among equals, more answered counters win. */
function progressScore(p: LessonProgress): number {
  const counts = Object.values(p.counters).reduce((a, b) => a + b, 0)
  return (p.completed ? 1_000_000 : 0) + counts
}

/** Pick the more-complete of two progress slices for the same lesson. Ties go to
 * `b` (the live run), which is the freshest in-memory truth. */
export function mergeLessonProgress(a: LessonProgress, b: LessonProgress): LessonProgress {
  return progressScore(b) >= progressScore(a) ? b : a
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
