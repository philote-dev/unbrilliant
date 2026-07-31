import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import {
  Monitor,
  MonitorSmartphone,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Smartphone,
  Sun,
} from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { AppShell } from "@/components/willow/AppShell"

import { cn } from "@/lib/utils"
import { useTheme, useOptionalTheme } from "@/lib/theme"
import App from "@/App"
import { AuthProvider } from "@/lib/auth"
import { NavigationProvider, type Screen } from "@/lib/navigation"
import { ConceptReviewProvider } from "@/features/progress/ConceptReviewProvider"
import { LessonRunProvider } from "@/features/lesson/useLessonRun"
import {
  CourseProgressProvider,
  useCourseProgress,
} from "@/features/progress/CourseProgressProvider"
import { LessonTopBar } from "@/components/willow/LessonTopBar"
import { SignInNudge } from "@/components/willow/SignInNudge"
import { comboToTier } from "@/components/willow/Flame"
import { Splash } from "@/components/willow/Splash"
import type { LessonModule } from "@/features/lesson/lessonModule"
import { stacksQueuesModule } from "@/lessons/stacksQueues"
import { arraysModule } from "@/lessons/arrays"
import { linkedListsModule } from "@/lessons/linkedLists"
import { hashTablesModule } from "@/lessons/hashTables"
import { treesModule } from "@/lessons/trees"
import { heapsModule } from "@/lessons/heaps"
import { graphsModule } from "@/lessons/graphs"
import { introModule } from "@/lessons/intro"
import { TransitLab } from "./TransitLab"
import { FlameLab } from "./FlameLab"
import { PathLab } from "./PathLab"
import { DecayLab } from "./DecayLab"
import { MasteryTreeLab } from "./MasteryTreeLab"
import { ProgressMetricsLab } from "./ProgressMetricsLab"
import { ReviewFlowLab } from "./ReviewFlowLab"
import { RetrievalLab } from "./RetrievalLab"
import { NavLab } from "./NavLab"
import { PolyLab } from "@/screens/PolyLab"
import * as fx from "@/components/willow/progress/fixtures"
import { OverallAccuracyTile } from "@/components/willow/progress/OverallAccuracyTile"
import { LifetimeTotalsTile } from "@/components/willow/progress/LifetimeTotalsTile"
import { LessonsMasteredTile } from "@/components/willow/progress/LessonsMasteredTile"
import { OverallMasteryTile } from "@/components/willow/progress/OverallMasteryTile"
import { StreakTile } from "@/components/willow/progress/StreakTile"
import { ActivityHeatmapTile } from "@/components/willow/progress/ActivityHeatmapTile"
import { AccuracyTrendTile } from "@/components/willow/progress/AccuracyTrendTile"
import { MasteryGrowthTile } from "@/components/willow/progress/MasteryGrowthTile"
import { AnswersPerDayTile } from "@/components/willow/progress/AnswersPerDayTile"
import { LastPracticedTile } from "@/components/willow/progress/LastPracticedTile"
import { ContributionCalendarTile } from "@/components/willow/progress/ContributionCalendarTile"
import { AchievementsTile } from "@/components/willow/progress/AchievementsTile"
import { PersonalBestsTile } from "@/components/willow/progress/PersonalBestsTile"
import { LevelProgressTile } from "@/components/willow/progress/LevelProgressTile"
import { WeeklyConsistencyTile } from "@/components/willow/progress/WeeklyConsistencyTile"
import { CourseRollupCard } from "@/components/willow/progress/CourseRollupCard"
import { CourseCompletionRingTile } from "@/components/willow/progress/CourseCompletionRingTile"
import { ProgressDashboard } from "@/screens/ProgressDashboard"
import type { ProgressMetrics } from "@/features/progress/progressMetrics"
import {
  GALLERY_NAV_GROUPS,
  type GalleryNavTarget,
  type InfraId,
  type MetricGroupId,
} from "./galleryNav"
import { GALLERY_LESSONS, type GalleryLessonId } from "./galleryLessons"
import { clampSidebarWidth, DEFAULT_SIDEBAR_WIDTH, sidebarWidthStyle } from "./gallerySidebar"
import { type LessonAction } from "@/features/lesson/engine"
import {
  createStacksQueues,
  resumeStacksQueues,
  stacksQueuesReducer,
  type SQPart,
  type SQState,
} from "@/features/lesson/stacksQueuesEngine"
import {
  arraysReducer,
  createArrays,
  resumeArrays,
  shiftFrames,
  type ArrayOp,
  type ArraysState,
} from "@/features/lesson/arraysEngine"
import { ArrayStrip } from "@/lessons/arrays/ArrayStrip"
import { SpreadsheetInsert } from "@/lessons/arrays/SpreadsheetInsert"
import { ParkingLot } from "@/lessons/arrays/ParkingLot"
import {
  createLinkedLists,
  linkedListsReducer,
  resumeLinkedLists,
  walkFrontierLL,
  type LinkedListsState,
} from "@/features/lesson/linkedListsEngine"
import {
  BUCKET_COUNT,
  bucketOf,
  bucketTargetId,
  createHashTables,
  hashTablesReducer,
  resumeHashTables,
  type HashPart,
  type HashTablesState,
} from "@/features/lesson/hashTablesEngine"
import {
  bstBuildNextStep,
  correctNextStep,
  createTrees,
  isBstBuildSolved,
  resumeTrees,
  sequenceFrontier,
  treesReducer,
  type TreesState,
} from "@/features/lesson/treesEngine"
import {
  createHeaps,
  heapsReducer,
  isSiftSolved,
  nextSwap,
  resumeHeaps,
  slotId,
  type HeapsPart,
  type HeapsState,
} from "@/features/lesson/heapsEngine"
import { HeapDualView } from "@/lessons/heaps/HeapDualView"
import { ERTriageBoard, PATIENT_ICON } from "@/lessons/heaps/ERTriageBoard"
import { MonitorMasthead } from "@/lessons/heaps/MonitorChrome"
import { patientFor, triageTier } from "@/lessons/heaps/triagePatients"
import {
  createGraphs,
  graphsReducer,
  missingPlanEdges,
  resumeGraphs,
  type GraphsState,
} from "@/features/lesson/graphsEngine"
import {
  currentAnswer,
  introReducer,
  resumeIntro,
  type IntroState,
  type IntroVariant,
} from "@/features/lesson/introEngine"

/* ------------------------------- phone frame ------------------------------- */

/**
 * A phone-sized themed frame. `transform` makes it the containing block for the
 * app's `position: fixed` chrome (bottom nav, pinned CTA), so they stick to the
 * frame instead of the window.
 */
function PhoneFrame({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "relative w-[390px] overflow-x-hidden overflow-y-auto rounded-[2.25rem] border border-neutral-300 bg-background shadow-2xl",
        className,
      )}
      style={{ transform: "translateZ(0)" }}
    >
      {children}
    </div>
  )
}

/* ------------------------------ screen stories ----------------------------- */

interface ScreenStory {
  id: string
  /** Short name shown in the sidebar. */
  label: string
  /** Full descriptive name shown in the top bar. */
  title: string
  initial: Screen
  /** Seed "entered a course" so dashboard / course-derived screens populate. */
  entered?: boolean
}

const SCREENS: ScreenStory[] = [
  { id: "home", label: "Home", title: "Home · vision", initial: { name: "home" } },
  {
    id: "home-dash",
    label: "Dashboard",
    title: "Home · dashboard",
    initial: { name: "home" },
    entered: true,
  },
  { id: "courses", label: "Courses", title: "Choose a course", initial: { name: "courses" } },
  {
    id: "course",
    label: "Course",
    title: "Course detail · path",
    initial: { name: "course", courseId: "data-structures" },
    entered: true,
  },
  {
    id: "signin",
    label: "Sign in",
    title: "Sign in",
    initial: { name: "signin", intent: "save" },
  },
  {
    id: "complete",
    label: "Complete",
    title: "Completion",
    initial: { name: "complete", lessonId: "stacks-and-queues" },
  },
  { id: "progress", label: "Progress", title: "Progress", initial: { name: "progress" } },
  { id: "settings", label: "Settings", title: "Settings", initial: { name: "settings" } },
]

function Entered({ children }: { children: ReactNode }) {
  const { enterCourse } = useCourseProgress()
  // Defer past the provider's own mount effects: for a guest it resets the
  // course selection to null in a parent effect (anonymous resume is disabled),
  // which runs after this child effect, so seed on the next macrotask to win.
  useEffect(() => {
    const id = setTimeout(() => enterCourse("data-structures"), 0)
    return () => clearTimeout(id)
  }, [enterCourse])
  return <>{children}</>
}

/**
 * The real app for one screen story, full-bleed (no phone frame). Rendered inside
 * the responsive preview iframe so the iframe's width drives the app's layout
 * (mobile column vs DesktopShell) instead of the monitor's width.
 */
function ScreenFrame({ story }: { story: ScreenStory }) {
  return (
    <AuthProvider>
      <NavigationProvider initial={story.initial}>
        <ConceptReviewProvider>
          <LessonRunProvider>
            <CourseProgressProvider>
              {story.entered ? (
                <Entered>
                  <App />
                </Entered>
              ) : (
                <App />
              )}
            </CourseProgressProvider>
          </LessonRunProvider>
        </ConceptReviewProvider>
      </NavigationProvider>
    </AuthProvider>
  )
}

/**
 * Single-frame entry: `gallery.html?frame=screen:<id>` renders only this story,
 * so the main gallery can embed it in a width-controlled iframe for cross-platform
 * preview.
 */
export function GalleryFrame({ frameKey }: { frameKey: string }) {
  const [kind, id, presetId] = frameKey.split(":")
  if (kind === "transit") return <TransitLab />
  if (kind === "screen") {
    const story = SCREENS.find((s) => s.id === id)
    if (story) return <ScreenFrame story={story} />
  }
  if (kind === "lab") {
    const renderLab = LESSON_FRAMES[id]
    if (renderLab) return renderLab(presetId ?? "")
  }
  return <div className="p-6 text-sm text-neutral-500">Unknown frame: {frameKey}</div>
}

/* ------------------------------- lesson lab -------------------------------- */

interface Preset<S> {
  id: string
  label: string
  make: () => S
}

/**
 * One lesson preset rendered through the real responsive `AppShell` (the mobile
 * column, or the DesktopShell with its side rail at lg+), the same way the app
 * shows a lesson. Rendered inside the cross-platform preview iframe so the frame
 * width decides the layout. Canned state comes from the preset; the Stage is live.
 */
function LessonFrame<S>({
  module,
  presets,
  presetId,
}: {
  module: LessonModule<S>
  presets: Preset<S>[]
  presetId: string
}) {
  const preset = presets.find((p) => p.id === presetId) ?? presets[0]
  const [state, setState] = useState<S>(() => preset.make())
  const dispatch = useCallback(
    (action: LessonAction) => setState((s) => module.reducer(s, action)),
    [module],
  )
  const Stage = module.Stage

  return (
    <AuthProvider>
      <NavigationProvider initial={{ name: "home" }}>
        <ConceptReviewProvider>
          <LessonRunProvider>
            <CourseProgressProvider>
              <AppShell bottomNav={false}>
                <div className="flex min-h-svh flex-col px-5 pb-6 pt-6">
                  <LessonTopBar
                    totalParts={module.totalParts}
                    filledParts={module.filledParts(state)}
                    tier={comboToTier(module.combo(state))}
                    onClose={() => {}}
                  />
                  {module.hasProgress(state) && (
                    <SignInNudge onStreak onSignIn={() => {}} onDismiss={() => {}} />
                  )}
                  <Stage state={state} dispatch={dispatch} />
                </div>
              </AppShell>
            </CourseProgressProvider>
          </LessonRunProvider>
        </ConceptReviewProvider>
      </NavigationProvider>
    </AuthProvider>
  )
}

/* ----------------------------- S&Q canned states ---------------------------- */

const SQ_SEED = 7
const sqAt = (part: SQPart): SQState =>
  resumeStacksQueues({ counters: {}, currentPart: part, completed: false }, SQ_SEED)
const sqApply = (s: SQState, ...actions: LessonAction[]): SQState =>
  actions.reduce(stacksQueuesReducer, s)

const SQ_PRESETS: Preset<SQState>[] = [
  { id: "stack-demo", label: "Stack · play", make: () => createStacksQueues(SQ_SEED) },
  { id: "stack-teach", label: "Stack · teach", make: () => sqAt("stack-teach") },
  { id: "predict", label: "Predict · idle", make: () => sqAt("stack-predict") },
  {
    id: "selected",
    label: "Predict · selected",
    make: () => sqApply(sqAt("stack-predict"), { type: "select", letter: "C" }),
  },
  {
    id: "correct",
    label: "Predict · correct",
    make: () =>
      sqApply(sqAt("stack-predict"), { type: "select", letter: "C" }, { type: "check" }),
  },
  {
    id: "nudge",
    label: "Predict · nudge",
    make: () =>
      sqApply(sqAt("stack-predict"), { type: "select", letter: "A" }, { type: "check" }),
  },
  {
    id: "fail",
    label: "Predict · fail",
    make: () =>
      sqApply(
        sqAt("stack-predict"),
        { type: "select", letter: "A" },
        { type: "check" },
        { type: "select", letter: "B" },
        { type: "check" },
      ),
  },
  {
    id: "why",
    label: "Predict · fail + why",
    make: () =>
      sqApply(
        sqAt("stack-predict"),
        { type: "select", letter: "A" },
        { type: "check" },
        { type: "select", letter: "B" },
        { type: "check" },
        { type: "reveal" },
      ),
  },
  { id: "queue-predict", label: "Queue · predict", make: () => sqAt("queue-predict") },
  { id: "realworld-undo", label: "Stack · undo", make: () => sqAt("stack-realworld") },
  { id: "realworld-printer", label: "Queue · printer", make: () => sqAt("queue-realworld") },
  { id: "construct", label: "Construct · idle", make: () => sqAt("stack-construct") },
  { id: "queue-construct", label: "Construct · queue", make: () => sqAt("queue-construct") },
  {
    id: "construct-pushing",
    label: "Construct · pushing",
    make: () =>
      sqApply(
        sqAt("stack-construct"),
        { type: "rewire", from: "C", to: "mouth" },
        { type: "rewire", from: "B", to: "mouth" },
      ),
  },
  {
    id: "construct-correct",
    label: "Construct · correct",
    make: () =>
      sqApply(
        sqAt("stack-construct"),
        { type: "rewire", from: "C", to: "mouth" },
        { type: "rewire", from: "B", to: "mouth" },
        { type: "rewire", from: "A", to: "mouth" },
        { type: "check" },
      ),
  },
  { id: "compare-classify", label: "Compare · classify", make: () => sqAt("compare") },
  {
    id: "compare-contrast",
    label: "Compare · contrast",
    make: () =>
      sqApply(
        sqAt("compare"),
        { type: "select", letter: "stack" },
        { type: "check" },
        { type: "next" },
      ),
  },
]

/* ---------------------------- Arrays canned states -------------------------- */

const ARR_SEED = 7
const arrAt = (part: string): ArraysState =>
  resumeArrays({ counters: {}, currentPart: part, completed: false }, ARR_SEED)
const arrRun = (s: ArraysState, ...a: LessonAction[]): ArraysState =>
  a.reduce(arraysReducer, s)

/** Solve whatever the current beat is, correctly (mirrors the engine test). */
function arrSolve(s: ArraysState): ArraysState {
  const q = s.question!
  if (q.kind === "place-cheapest") {
    return arrRun(s, { type: "rewire", from: "X", to: q.answer! }, { type: "check" })
  }
  if (q.options == null && q.answerIndex != null) {
    return arrRun(s, { type: "select", letter: String(q.answerIndex) }, { type: "check" })
  }
  return arrRun(s, { type: "select", letter: q.answer! }, { type: "check" })
}

const ARR_PRESETS: Preset<ArraysState>[] = [
  { id: "play-access", label: "Play · access", make: () => createArrays(ARR_SEED) },
  { id: "jump", label: "Jump · idle", make: () => arrAt("jump") },
  { id: "jump-correct", label: "Jump · correct (arc)", make: () => arrSolve(arrAt("jump")) },
  { id: "scan", label: "Scan · idle", make: () => arrAt("scan") },
  { id: "scan-correct", label: "Scan · correct (walk)", make: () => arrSolve(arrAt("scan")) },
  { id: "play-mutate", label: "Play · mutate", make: () => arrAt("play-mutate") },
  { id: "insert", label: "Insert · idle", make: () => arrAt("insert") },
  { id: "insert-correct", label: "Insert · correct (ripple)", make: () => arrSolve(arrAt("insert")) },
  { id: "delete", label: "Delete · idle", make: () => arrAt("delete") },
  { id: "delete-correct", label: "Delete · correct (ripple)", make: () => arrSolve(arrAt("delete")) },
  { id: "place", label: "Place · idle", make: () => arrAt("place-cheapest") },
  {
    id: "place-placing",
    label: "Place · middle drop",
    make: () => arrRun(arrAt("place-cheapest"), { type: "rewire", from: "X", to: "gap-1" }),
  },
  { id: "place-correct", label: "Place · correct (end)", make: () => arrSolve(arrAt("place-cheapest")) },
  { id: "realworld", label: "Real-world · idle", make: () => arrAt("realworld") },
  { id: "realworld-correct", label: "Real-world · correct", make: () => arrSolve(arrAt("realworld")) },
  { id: "teach-grow", label: "Teach · grow (reject)", make: () => arrAt("teach-grow") },
  { id: "grow", label: "Grow · idle", make: () => arrAt("grow") },
  {
    id: "grow-growone",
    label: "Grow · grow-by-one (hint + loop)",
    make: () => arrRun(arrAt("grow"), { type: "select", letter: "growone" }, { type: "check" }),
  },
  { id: "grow-correct", label: "Grow · correct (burst)", make: () => arrSolve(arrAt("grow")) },
  { id: "grow-summary", label: "Grow · summary", make: () => arrAt("grow-summary") },
]

/* ------------------------- Linked Lists canned states ------------------------ */

const LL_SEED = 5
const llAt = (part: string): LinkedListsState =>
  resumeLinkedLists({ counters: {}, currentPart: part, completed: false }, LL_SEED)
const llRun = (start: LinkedListsState, ...actions: LessonAction[]): LinkedListsState =>
  actions.reduce(linkedListsReducer, start)

/** The pinned correct order: save the tail (X→at) THEN splice (prev→X). */
const llCorrectRewires = (s: LinkedListsState): LessonAction[] =>
  s.question!.rewires.map((r) => ({ type: "rewire", from: r.from, to: r.to }))

/** Forced walk: tap the next legal hop `hops` times (traverse / doubly-walk). */
const llWalk = (start: LinkedListsState, hops: number): LinkedListsState => {
  let cur = start
  for (let i = 0; i < hops; i++) {
    const frontier = walkFrontierLL(cur)
    if (frontier < 0 || !cur.question) break
    cur = linkedListsReducer(cur, { type: "select", letter: cur.question.nodes[frontier] })
  }
  return cur
}

/** Walk to the asked node, then commit: a cleared forced walk (forward or backward). */
const llWalkSolve = (start: LinkedListsState): LinkedListsState => {
  const q = start.question!
  const hops = q.backward ? q.nodes.length - 1 - q.targetIndex : q.targetIndex
  return llRun(llWalk(start, hops), { type: "check" })
}

/** Scripted-write beats (playlist / doubly-splice): perform the next `count` writes in order. */
const llScript = (start: LinkedListsState, count: number): LinkedListsState => {
  let cur = start
  for (let i = 0; i < count; i++) {
    const q = cur.question
    if (!q) break
    const script = q.kind === "playlist" ? q.flatWrites : q.doublyWrites
    const w = script[cur.writes.length]
    if (!w) break
    cur = linkedListsReducer(cur, { type: "rewire", from: w.from, to: w.to })
  }
  return cur
}

const LL_PRESETS: Preset<LinkedListsState>[] = [
  { id: "node-demo", label: "Node demo · drag", make: () => createLinkedLists(LL_SEED) },
  { id: "teach", label: "Teach · pointers", make: () => llAt("teach") },
  { id: "traverse", label: "Traverse · idle", make: () => llAt("traverse") },
  {
    id: "traverse-mid",
    label: "Traverse · forced walk (mid)",
    make: () => {
      const s = llAt("traverse")
      return llWalk(s, Math.max(1, s.question!.targetIndex - 1))
    },
  },
  { id: "traverse-correct", label: "Traverse · arrived (correct)", make: () => llWalkSolve(llAt("traverse")) },
  { id: "rewire-insert", label: "Insert · idle", make: () => llAt("rewire-insert") },
  // NOTE: an "insert correct/reveal" preset is intentionally omitted. The post-correct
  // RewireReplay throws in product code: NodeGraph only positions the new node (X) box
  // in mode "rewire", but the replay runs in mode "replay" and the arrow loop guards the
  // target box, not the source, so drawing X's pointer reads `boxes.get("X")!.x` on
  // undefined. See the demoing report. (delete-correct's bypass replay has no new node, so
  // it renders fine.)
  {
    id: "insert-orphan",
    label: "Insert · orphaned tail (unsafe order)",
    make: () => {
      const splice = llAt("rewire-insert").question!.rewires[1] // prev → X, done FIRST = catastrophe
      return llRun(llAt("rewire-insert"), { type: "rewire", from: splice.from, to: splice.to })
    },
  },
  {
    id: "insert-fail",
    label: "Insert · broke the list (fail)",
    make: () => {
      const splice = llAt("rewire-insert").question!.rewires[1]
      return llRun(llAt("rewire-insert"), { type: "rewire", from: splice.from, to: splice.to }, { type: "check" })
    },
  },
  { id: "rewire-delete", label: "Delete · idle", make: () => llAt("rewire-delete") },
  {
    id: "delete-correct",
    label: "Delete · correct (bypassed)",
    make: () => {
      const s = llAt("rewire-delete")
      return llRun(s, ...llCorrectRewires(s), { type: "check" })
    },
  },
  { id: "predict", label: "Predict · idle", make: () => llAt("predict") },
  // NOTE: a "predict orphan reveal" preset is intentionally omitted: its break replay is
  // predictBreakFrames in NodeGraph mode "replay", which hits the same missing new-node-box
  // crash described on the insert beat above. See the demoing report.
  { id: "playlist-insert", label: "Playlist · insert phase", make: () => llAt("playlist") },
  { id: "playlist-delete", label: "Playlist · delete phase", make: () => llScript(llAt("playlist"), 2) },
  { id: "playlist-reorder", label: "Playlist · reorder phase", make: () => llScript(llAt("playlist"), 3) },
  { id: "playlist-solved", label: "Playlist · solved", make: () => llScript(llAt("playlist"), 6) },
  { id: "contrast-insert", label: "Contrast insert · pick", make: () => llAt("contrast-insert") },
  {
    id: "contrast-insert-why",
    label: "Contrast insert · why-MCQ",
    make: () => llRun(llAt("contrast-insert"), { type: "select", letter: "list" }, { type: "check" }),
  },
  {
    id: "contrast-insert-correct",
    label: "Contrast insert · why correct",
    make: () => {
      const s = llRun(llAt("contrast-insert"), { type: "select", letter: "list" }, { type: "check" })
      return llRun(s, { type: "select", letter: s.question!.whyAnswer }, { type: "check" })
    },
  },
  { id: "contrast-reach", label: "Contrast reach · pick", make: () => llAt("contrast-reach") },
  {
    id: "contrast-reach-why",
    label: "Contrast reach · why-MCQ",
    make: () => llRun(llAt("contrast-reach"), { type: "select", letter: "array" }, { type: "check" }),
  },
  { id: "doubly-demo", label: "Doubly · both-ways demo", make: () => llAt("doubly-demo") },
  { id: "doubly-splice", label: "Doubly splice · idle", make: () => llAt("doubly-splice") },
  { id: "doubly-splice-mid", label: "Doubly splice · mid (2 writes)", make: () => llScript(llAt("doubly-splice"), 2) },
  { id: "doubly-splice-solved", label: "Doubly splice · solved", make: () => llScript(llAt("doubly-splice"), 4) },
  { id: "doubly-walk", label: "Doubly walk · idle", make: () => llAt("doubly-walk") },
  {
    id: "doubly-walk-mid",
    label: "Doubly walk · backward (mid)",
    make: () => {
      const s = llAt("doubly-walk")
      const hops = s.question!.nodes.length - 1 - s.question!.targetIndex
      return llWalk(s, Math.max(1, hops - 1))
    },
  },
  { id: "doubly-walk-correct", label: "Doubly walk · arrived (correct)", make: () => llWalkSolve(llAt("doubly-walk")) },
]

/* ------------------------- Hash Tables canned states ------------------------ */

const HT_SEED = 4
const htAt = (part: HashPart): HashTablesState =>
  resumeHashTables({ counters: {}, currentPart: part, completed: false }, HT_SEED)
const htRun = (start: HashTablesState, ...actions: LessonAction[]): HashTablesState =>
  actions.reduce(hashTablesReducer, start)
/** Drop the beat's in-flight key onto a bucket (drag beats). */
const htDrop = (s: HashTablesState, bucket: string): HashTablesState =>
  htRun(s, { type: "rewire", from: s.question!.key!, to: bucket })

/** Switch the design beat's combine rule (drives the live distribution). */
const htDesign = (s: HashTablesState, rule: string, buckets?: number): HashTablesState => {
  let cur = htRun(s, { type: "select", letter: `rule:${rule}` })
  if (buckets != null) cur = htRun(cur, { type: "select", letter: `buckets:${buckets}` })
  return cur
}

const HT_PRESETS: Preset<HashTablesState>[] = [
  { id: "demo", label: "Demo · scan vs jump (abstract)", make: () => createHashTables(HT_SEED) },
  { id: "teach-hash", label: "Teach · key→bin (HashBox)", make: () => htAt("teach-hash") },
  { id: "hash-cat", label: "Hash · drop cat (drag)", make: () => htAt("hash-cat") },
  {
    id: "hash-cat-placed",
    label: "Hash · placed (ready)",
    make: () => {
      const s = htAt("hash-cat")
      return htDrop(s, s.question!.answer)
    },
  },
  {
    id: "hash-cat-correct",
    label: "Hash · correct",
    make: () => {
      const s = htAt("hash-cat")
      return htRun(htDrop(s, s.question!.answer), { type: "check" })
    },
  },
  {
    id: "hash-cat-nudge",
    label: "Hash · nudge (wrong bucket)",
    make: () => {
      const s = htAt("hash-cat")
      const wrong = bucketTargetId((bucketOf(s.question!.key!) + 1) % BUCKET_COUNT)
      return htRun(htDrop(s, wrong), { type: "check" })
    },
  },
  { id: "hash-cat-again", label: "Hash · fresh key (tap)", make: () => htAt("hash-cat-again") },
  {
    id: "hash-cat-again-correct",
    label: "Hash · fresh key correct",
    make: () => {
      const s = htAt("hash-cat-again")
      return htRun(s, { type: "select", letter: s.question!.answer }, { type: "check" })
    },
  },
  { id: "hash-dog", label: "Hash · drop dog (drag)", make: () => htAt("hash-dog") },
  { id: "teach-collision", label: "Teach · collision chain", make: () => htAt("teach-collision") },
  { id: "collide-sun", label: "Collision · sun (MCQ)", make: () => htAt("collide-sun") },
  {
    id: "collide-sun-correct",
    label: "Collision · append (correct)",
    make: () => htRun(htAt("collide-sun"), { type: "select", letter: "append" }, { type: "check" }),
  },
  { id: "collide-ant", label: "Collision · ant (deeper)", make: () => htAt("collide-ant") },
  { id: "collide-pig", label: "Collision · pig (squash)", make: () => htAt("collide-pig") },
  { id: "hash-build-demo", label: "Sandbox · make a hash", make: () => htAt("hash-build-demo") },
  { id: "hash-design", label: "Design · idle (collides)", make: () => htAt("hash-design") },
  {
    id: "hash-design-solved",
    label: "Design · solved (sum spreads)",
    make: () => htRun(htDesign(htAt("hash-design"), "sum"), { type: "check" }),
  },
  { id: "lookup-found", label: "Lookup · found (cost)", make: () => htAt("lookup-found") },
  {
    id: "lookup-found-correct",
    label: "Lookup · found correct",
    make: () => {
      const s = htAt("lookup-found")
      return htRun(s, { type: "select", letter: s.question!.answer }, { type: "check" })
    },
  },
  { id: "lookup-absent", label: "Lookup · absent", make: () => htAt("lookup-absent") },
  {
    id: "lookup-absent-correct",
    label: "Lookup · absent correct",
    make: () => {
      const s = htAt("lookup-absent")
      return htRun(s, { type: "select", letter: s.question!.answer }, { type: "check" })
    },
  },
  { id: "realworld", label: "Real-world · warehouse (drag)", make: () => htAt("realworld") },
  {
    id: "realworld-correct",
    label: "Real-world · correct",
    make: () => {
      const s = htAt("realworld")
      return htRun(htDrop(s, s.question!.answer), { type: "check" })
    },
  },
]

/* --------------------------- Trees canned states --------------------------- */

const TR_SEED = 5
const trAt = (part: string): TreesState =>
  resumeTrees({ counters: {}, currentPart: part, completed: false }, TR_SEED)
const trRun = (s: TreesState, ...actions: LessonAction[]): TreesState =>
  actions.reduce(treesReducer, s)

/** Build-the-BST: perform the next `steps` descend/drop taps (the heaps build pattern). */
const trBuild = (start: TreesState, steps: number): TreesState => {
  let cur = start
  for (let i = 0; i < steps && cur.build && !isBstBuildSolved(cur.build); i++) {
    const step = bstBuildNextStep(cur.build)
    if (!step) break
    const letter = step.kind === "node" ? step.id : `ghost:${step.side}`
    cur = treesReducer(cur, { type: "select", letter })
  }
  return cur
}
/** Grow the whole BST by descending + dropping every key (a cleared build). */
const trBuildSolve = (start: TreesState): TreesState => trBuild(start, 64)

/** Descend (locate) beats: tap the correct path, then Check (find-hit / insert / find-big). */
const trDescendSolve = (start: TreesState): TreesState => {
  let cur = start
  for (let i = 0; i < 24; i++) {
    const step = correctNextStep(cur)
    if (!step) break
    const letter = step.kind === "node" ? step.id : `ghost:${step.side}`
    cur = treesReducer(cur, { type: "select", letter })
  }
  return treesReducer(cur, { type: "check" })
}

/** In-order sequence: tap the next `steps` frontier nodes (only the next is legal). */
const trSeq = (start: TreesState, steps: number): TreesState => {
  let cur = start
  for (let i = 0; i < steps; i++) {
    const f = sequenceFrontier(cur)
    if (!f) break
    cur = treesReducer(cur, { type: "select", letter: f })
  }
  return cur
}

const TR_PRESETS: Preset<TreesState>[] = [
  { id: "demo", label: "Demo · descend", make: () => createTrees(TR_SEED) },
  { id: "teach-descend", label: "Teach · descend", make: () => trAt("teach-descend") },
  { id: "find-hit", label: "Find · hit", make: () => trAt("find-hit") },
  { id: "find-hit-correct", label: "Find · hit (halving)", make: () => trDescendSolve(trAt("find-hit")) },
  { id: "find-miss", label: "Find · miss (ghost)", make: () => trAt("find-miss") },
  { id: "insert", label: "Insert · ghost slot", make: () => trAt("insert") },
  { id: "watched-build", label: "Watched build · auto-play", make: () => trAt("watched-build") },
  { id: "build-bst-1", label: "Build BST 1 · idle", make: () => trAt("build-bst-1") },
  { id: "build-bst-1-mid", label: "Build BST 1 · mid (descending)", make: () => trBuild(trAt("build-bst-1"), 3) },
  { id: "build-bst-1-solved", label: "Build BST 1 · solved", make: () => trBuildSolve(trAt("build-bst-1")) },
  { id: "build-bst-2", label: "Build BST 2 · idle", make: () => trAt("build-bst-2") },
  { id: "find-big", label: "Find · big tree", make: () => trAt("find-big") },
  { id: "find-big-correct", label: "Find · big tree (solved)", make: () => trDescendSolve(trAt("find-big")) },
  { id: "teach-inorder", label: "Teach · in-order", make: () => trAt("teach-inorder") },
  { id: "sequence-a", label: "Sequence A · frontier (start)", make: () => trAt("sequence-a") },
  { id: "sequence-a-mid", label: "Sequence A · frontier (mid)", make: () => trSeq(trAt("sequence-a"), 3) },
  { id: "sequence-b", label: "Sequence B · zigzag", make: () => trAt("sequence-b") },
  { id: "sequence-c", label: "Sequence C · larger", make: () => trAt("sequence-c") },
  { id: "realworld", label: "Real-world · bracket", make: () => trAt("realworld") },
  { id: "compare-shape", label: "Compare · idle (de-cued)", make: () => trAt("compare-shape") },
  {
    id: "compare-rebalance",
    label: "Compare · post-correct (rebalance)",
    make: () => trRun(trAt("compare-shape"), { type: "select", letter: "a-fewer" }, { type: "check" }),
  },
  { id: "contrast-list", label: "Contrast · list vs BST", make: () => trAt("contrast-list") },
]

/* --------------------------- Heaps canned states --------------------------- */

const HP_SEED = 6
const hpAt = (part: string): HeapsState =>
  resumeHeaps({ counters: {}, currentPart: part, completed: false }, HP_SEED)
/** A do-the-sift beat resumed at a specific seed (drives the seed-sample grid). */
const hpAtSeed = (part: HeapsPart, seed: number): HeapsState =>
  resumeHeaps({ counters: {}, currentPart: part, completed: false }, seed)
const hpRun = (s: HeapsState, ...actions: LessonAction[]): HeapsState =>
  actions.reduce(heapsReducer, s)
/** Propose a do-the-sift swap (the rewire gesture carries the two slot ids). */
const hpSwap = (s: HeapsState, a: number, b: number): HeapsState =>
  hpRun(s, { type: "rewire", from: slotId(a), to: slotId(b) })

// The do-the-sift heaps are seeded-generated, so the correct swap line differs per
// seed. These helpers read it off the live `sift` beat instead of hard-coding it, so
// the presets stay correct no matter what HP_SEED generates.
/** Perform the first `steps` correct do-the-sift swaps. */
const hpStepSift = (s: HeapsState, steps: number): HeapsState => {
  let cur = s
  for (let i = 0; i < steps && cur.sift && !isSiftSolved(cur.sift); i++) {
    const sw = nextSwap(cur.sift)!
    cur = hpSwap(cur, sw.a, sw.b)
  }
  return cur
}
/** Perform every correct do-the-sift swap until the heap settles. */
const hpSolveSift = (s: HeapsState): HeapsState => {
  let cur = s
  let guard = 0
  while (cur.sift && !isSiftSolved(cur.sift) && guard++ < 24) {
    const sw = nextSwap(cur.sift)!
    cur = hpSwap(cur, sw.a, sw.b)
  }
  return cur
}
/** Hold the mover and tap a slot that is NOT its swap target: a wrong-move nudge. */
const hpWrongSift = (s: HeapsState): HeapsState => {
  const beat = s.sift
  if (!beat) return s
  const sw = nextSwap(beat)!
  const wrong = beat.heap.findIndex((_, i) => i !== sw.a && i !== sw.b)
  return hpRun(s, { type: "select", letter: slotId(sw.a) }, { type: "rewire", from: slotId(sw.a), to: slotId(wrong) })
}

//   build-a-heap [18,27,24,40,33,36] -> learner swaps {1,0},{3,1},{1,0},{4,1},{5,2}
//   (build-a-heap stays curated, so this fixed line is still correct).
const HP_BUILD_LINE = [
  [1, 0],
  [3, 1],
  [1, 0],
  [4, 1],
  [5, 2],
] as const
/** Replay the first `upto` build-a-heap swaps (the curated correct line above). */
const hpBuild = (upto: number): HeapsState =>
  HP_BUILD_LINE.slice(0, upto).reduce((s, [a, b]) => hpSwap(s, a, b), hpAt("build-a-heap"))

// The ER synthesis drives `state.synthesis` (a multi-step plan), so these read the
// next correct swap off the live synthesis sift rather than hard-coding the line.
/** Perform the first `steps` correct ER-synthesis swaps (across admit/discharge/re-triage). */
const hpSynthStep = (s: HeapsState, steps: number): HeapsState => {
  let cur = s
  for (let i = 0; i < steps && cur.synthesis?.sift; i++) {
    const sw = nextSwap(cur.synthesis.sift)!
    cur = hpSwap(cur, sw.a, sw.b)
  }
  return cur
}
/** Perform every correct ER-synthesis swap until the whole sequence is solved. */
const hpSynthSolve = (s: HeapsState): HeapsState => {
  let cur = s
  let guard = 0
  while (cur.synthesis?.sift && guard++ < 24) {
    const sw = nextSwap(cur.synthesis.sift)!
    cur = hpSwap(cur, sw.a, sw.b)
  }
  return cur
}

const HP_PRESETS: Preset<HeapsState>[] = [
  { id: "demo", label: "Sandbox · free-play insert", make: () => createHeaps(HP_SEED) },
  { id: "teach-array", label: "Teach · lives in an array", make: () => hpAt("teach-array") },
  { id: "teach-rule", label: "Teach · heap rule", make: () => hpAt("teach-rule") },
  // Do-the-sift sift-up 1 (small, generated): idle / travel (mid) / wrong / solved.
  { id: "siftup-do", label: "Sift-up 1 · do (idle)", make: () => hpAt("siftup-1") },
  { id: "siftup-travel", label: "Sift-up 1 · travel (mid)", make: () => hpStepSift(hpAt("siftup-1"), 1) },
  { id: "siftup-wrong", label: "Sift-up 1 · wrong (nudge)", make: () => hpWrongSift(hpAt("siftup-1")) },
  { id: "siftup-solved", label: "Sift-up 1 · solved", make: () => hpSolveSift(hpAt("siftup-1")) },
  // Do-the-sift sift-up 2 (bigger, generated): the new graded rep.
  { id: "siftup2-do", label: "Sift-up 2 · bigger (idle)", make: () => hpAt("siftup-2") },
  { id: "siftup2-travel", label: "Sift-up 2 · travel (mid)", make: () => hpStepSift(hpAt("siftup-2"), 1) },
  { id: "siftup2-solved", label: "Sift-up 2 · solved", make: () => hpSolveSift(hpAt("siftup-2")) },
  // Build arc: the watched build (auto-plays), then build-a-heap (graded).
  { id: "watched-build", label: "Watched build · auto-play", make: () => hpAt("watched-build") },
  { id: "build-idle", label: "Build · idle", make: () => hpBuild(0) },
  { id: "build-mid", label: "Build · mid (sifting 40)", make: () => hpBuild(2) },
  { id: "build-solved", label: "Build · solved", make: () => hpBuild(HP_BUILD_LINE.length) },
  { id: "teach-extract", label: "Teach · extract hand-off (ER)", make: () => hpAt("teach-extract") },
  // Do-the-sift sift-down 1 (small, generated): hand-off idle / travel / wrong / solved.
  { id: "siftdown-do", label: "Sift-down 1 · hand-off (idle)", make: () => hpAt("siftdown-1") },
  { id: "siftdown-travel", label: "Sift-down 1 · travel (mid)", make: () => hpStepSift(hpAt("siftdown-1"), 1) },
  { id: "siftdown-wrong", label: "Sift-down 1 · wrong (nudge)", make: () => hpWrongSift(hpAt("siftdown-1")) },
  { id: "siftdown-solved", label: "Sift-down 1 · solved", make: () => hpSolveSift(hpAt("siftdown-1")) },
  // Do-the-sift sift-down 2 (deeper, generated).
  { id: "siftdown-deep", label: "Sift-down 2 · deeper (idle)", make: () => hpAt("siftdown-2") },
  { id: "siftdown-deep-solved", label: "Sift-down 2 · solved", make: () => hpSolveSift(hpAt("siftdown-2")) },
  // ER extract skin (repurposed siftup-skin): do-the-sift discharge on the ER board.
  { id: "er-extract-do", label: "ER extract · discharge (idle)", make: () => hpAt("siftup-skin") },
  { id: "er-extract-travel", label: "ER extract · travel (mid)", make: () => hpStepSift(hpAt("siftup-skin"), 1) },
  { id: "er-extract-wrong", label: "ER extract · wrong (nudge)", make: () => hpWrongSift(hpAt("siftup-skin")) },
  { id: "er-extract-solved", label: "ER extract · solved", make: () => hpSolveSift(hpAt("siftup-skin")) },
  { id: "map-child", label: "Map · larger child", make: () => hpAt("map-child") },
  { id: "map-parent", label: "Map · parent", make: () => hpAt("map-parent") },
  { id: "contrast-place", label: "Contrast · heap vs BST", make: () => hpAt("contrast-place") },
  { id: "contrast-samedata", label: "Contrast · same data", make: () => hpAt("contrast-samedata") },
  // ER synthesis (multi-step, one slot): each phase + solved, on the current ER look.
  { id: "er-synth-admit", label: "ER synthesis · admit", make: () => hpAt("er-synthesis") },
  { id: "er-synth-discharge", label: "ER synthesis · discharge", make: () => hpSynthStep(hpAt("er-synthesis"), 1) },
  { id: "er-synth-retriage", label: "ER synthesis · re-triage", make: () => hpSynthStep(hpAt("er-synthesis"), 3) },
  { id: "er-synth-solved", label: "ER synthesis · solved", make: () => hpSynthSolve(hpAt("er-synthesis")) },
]

/**
 * The seed-sample view (the replay-variety validation surface): for one generated
 * do-the-sift beat it renders N fixed seeds at once, so the owner can eyeball the
 * variety and catch awkward instances before promoting. The seed list is fixed, so
 * the screenshots stay stable. Rendered through `HeapDualView` (the working heap with
 * the next correct swap highlighted) rather than the full Stage, so the grid stays
 * compact and the heaps themselves are the thing under review.
 */
const HP_SEED_SAMPLE_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]

const HP_SEED_SAMPLE_BEATS: { id: string; label: string; part: HeapsPart }[] = [
  { id: "seed-siftup-1", label: "Seeds · sift-up 1", part: "siftup-1" },
  { id: "seed-siftup-2", label: "Seeds · sift-up 2", part: "siftup-2" },
  { id: "seed-siftdown-1", label: "Seeds · sift-down 1", part: "siftdown-1" },
  { id: "seed-siftdown-2", label: "Seeds · sift-down 2", part: "siftdown-2" },
]

function HeapsSeedSample({ part }: { part: HeapsPart }) {
  return (
    <div className="h-full overflow-y-auto bg-background p-6">
      <div
        style={{
          display: "grid",
          gap: 20,
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
        }}
      >
        {HP_SEED_SAMPLE_SEEDS.map((seed) => {
          const s = hpAtSeed(part, seed)
          const beat = s.sift
          const q = s.question
          if (!beat || !q) return null
          const swaps = beat.path.length
          const next = nextSwap(beat)
          const detail =
            q.insertKey != null
              ? `insert ${q.insertKey} · ${swaps} ${swaps === 1 ? "swap" : "swaps"}`
              : `extract ${q.extracted} · ${swaps} ${swaps === 1 ? "swap" : "swaps"}`
          return (
            <div
              key={seed}
              className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex w-full items-center justify-between">
                <span className="text-xs font-bold text-foreground">seed {seed}</span>
                <span className="text-[11px] font-medium text-muted-foreground">{detail}</span>
              </div>
              <HeapDualView
                heap={beat.heap}
                compact
                highlightSlots={next ? [next.a] : []}
                siftPair={next}
                reducedMotion
                srLabel={`seed ${seed}: ${detail}`}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ------------------------- Heaps ER-look (promoted) ------------------------ */

/**
 * The promoted ER look, in a self-contained themed monitor for quick review (the
 * live `er-extract` / `er-synthesis` presets below render the same look through the
 * real Stage). One refined direction: a theme-aware hospital monitor (white + red
 * in light, near-black + red in dark) with the compact ECG lifeline inline in the
 * header, the most-urgent root highlighted in red, patients shown by triage tier
 * (so a re-triage re-tiers rather than swapping a name), and a quiet one-line note
 * on what the numbers mean.
 */
const ER_SAMPLE = [95, 90, 80, 60, 50, 40]

interface ERShell {
  bg: string
  cardBg: string
  ink: string
  sub: string
  faint: string
  hairline: string
  bannerBg: string
  red: string
}

function erShell(mode: "light" | "dark"): ERShell {
  return mode === "light"
    ? {
        bg: "radial-gradient(120% 70% at 50% -10%, rgba(229,52,58,0.07), transparent 60%), linear-gradient(180deg, #ffffff 0%, #f6f8fb 100%)",
        cardBg: "#ffffff",
        ink: "#0f1115",
        sub: "#475569",
        faint: "#94a3b8",
        hairline: "#e3e7ee",
        bannerBg: "#f8fafc",
        red: "#e5343a",
      }
    : {
        bg: "radial-gradient(120% 70% at 50% -10%, rgba(251,90,96,0.14), transparent 60%), linear-gradient(180deg, #0b1220 0%, #0e1626 60%, #0b1220 100%)",
        cardBg: "#0d1219",
        ink: "#e6e8ec",
        sub: "#94a3b8",
        faint: "#6b7280",
        hairline: "rgba(255,255,255,0.10)",
        bannerBg: "rgba(255,255,255,0.03)",
        red: "#fb5a60",
      }
}

/** The hero banner: the most-urgent (or being-discharged) patient, named, red chip. */
function ERBanner({
  heap,
  label,
  sublabel,
  shell,
}: {
  heap: number[]
  label: string
  sublabel: string
  shell: ERShell
}) {
  const p = patientFor(heap[0], heap)
  const Glyph = PATIENT_ICON[p.icon]
  return (
    <div
      className="flex items-center gap-3 rounded-xl border p-2.5"
      style={{ borderColor: shell.hairline, background: shell.bannerBg }}
    >
      <div className="flex flex-col leading-none">
        <span className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: shell.red }}>
          {label}
        </span>
        <span className="mt-1 text-[9px] uppercase tracking-wide" style={{ color: shell.faint }}>
          {sublabel}
        </span>
      </div>
      <span
        className="flex h-10 min-w-10 items-center justify-center rounded-lg px-2 text-lg font-extrabold text-white"
        style={{ backgroundColor: shell.red }}
      >
        {p.severity}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-bold" style={{ color: shell.ink }}>
          {p.name}
        </p>
        <p className="text-[11px]" style={{ color: shell.sub }}>
          {triageTier(p.level).label} · Priority {p.level}
        </p>
      </div>
      <Glyph className="size-5 shrink-0" style={{ color: shell.red }} />
    </div>
  )
}

/** The three ER-synthesis phases, with the active one lit red. Decorative. */
function ERPhaseRail({ active, shell }: { active: number; shell: ERShell }) {
  const phases = ["Admit", "Discharge", "Re-triage"]
  return (
    <div className="flex items-center justify-center gap-1.5">
      {phases.map((p, i) => {
        const isActive = i === active
        return (
          <span
            key={p}
            className="rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide"
            style={{
              borderColor: isActive ? shell.red : shell.hairline,
              color: isActive ? shell.red : shell.faint,
              background: isActive ? `${shell.red}1f` : "transparent",
            }}
          >
            {p}
          </span>
        )
      })}
    </div>
  )
}

/** One state of the promoted look: the themed monitor card around the refined board. */
function ERStateCard({
  mode,
  state,
}: {
  mode: "light" | "dark"
  state: "board" | "discharge" | "synthesis"
}) {
  const shell = erShell(mode)
  const bannerLabel =
    state === "discharge" ? "Discharging" : state === "synthesis" ? "ER board" : "Most urgent"
  const bannerSub =
    state === "discharge" ? "top of board" : state === "synthesis" ? "mid re-triage" : "top of board"
  const prompt =
    state === "discharge"
      ? "Discharge the top: tap them, then their more urgent child, to sink them."
      : state === "synthesis"
        ? "Re-triage: tap the re-assessed patient, then the neighbour they trade with."
        : "The most urgent patient is always on top. Tap a patient to hold them."

  // Decorative do-the-sift cues over a valid board (the figure never grades).
  const boardProps =
    state === "discharge"
      ? { selectedSlot: 0 as number | null, connectorSlot: 0 as number | null, highlightSlots: [1, 2] }
      : state === "synthesis"
        ? { selectedSlot: 1 as number | null, connectorSlot: 1 as number | null, highlightSlots: [3, 4] }
        : {
            selectedSlot: null as number | null,
            connectorSlot: null as number | null,
            highlightSlots: [] as number[],
          }

  return (
    <div
      className="overflow-hidden rounded-3xl border"
      style={{ background: shell.cardBg, borderColor: shell.hairline }}
    >
      <div className="px-4 pt-3">
        <MonitorMasthead reduced={false} surface={mode} />
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4 pt-3">
        <ERBanner heap={ER_SAMPLE} label={bannerLabel} sublabel={bannerSub} shell={shell} />
        <p className="text-center text-xs" style={{ color: shell.sub }}>
          {prompt}
        </p>
        {state === "synthesis" && <ERPhaseRail active={1} shell={shell} />}
        <div className="py-1">
          <ERTriageBoard
            heap={ER_SAMPLE}
            surface={mode}
            accent="red"
            tier
            selectedSlot={boardProps.selectedSlot}
            connectorSlot={boardProps.connectorSlot}
            highlightSlots={boardProps.highlightSlots}
            srLabel={`ER board, top to bottom, is ${ER_SAMPLE.join(", ")}.`}
          />
        </div>
      </div>
    </div>
  )
}

/** The promoted ER look, its three key states stacked for review (light + dark). */
function ERLookFrame() {
  const mode = useOptionalTheme()
  const shell = erShell(mode)
  const states: { id: "board" | "discharge" | "synthesis"; label: string }[] = [
    { id: "board", label: "Triage board" },
    { id: "discharge", label: "ER extract · discharge" },
    { id: "synthesis", label: "ER synthesis · re-triage" },
  ]
  return (
    <div className="min-h-svh w-full px-4 py-5" style={{ background: shell.bg }}>
      <div className="mx-auto flex max-w-[360px] flex-col gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: shell.red }}>
            ER look · refined
          </p>
          <p className="mt-1 text-sm font-semibold" style={{ color: shell.ink }}>
            Inline ECG lifeline, red-highlighted root, triage tiers
          </p>
          <p className="text-xs" style={{ color: shell.sub }}>
            Theme-aware: white + red in light, black + red in dark
          </p>
        </div>
        {states.map((s) => (
          <div key={s.id} className="flex flex-col gap-1.5">
            <span
              className="text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: shell.sub }}
            >
              {s.label}
            </span>
            <ERStateCard mode={mode} state={s.id} />
          </div>
        ))}
      </div>
    </div>
  )
}

/* --------------------------- Graphs canned states -------------------------- */

const GR_SEED = 8
const grAt = (part: string): GraphsState =>
  resumeGraphs({ counters: {}, currentPart: part, completed: false }, GR_SEED)
const grRun = (s: GraphsState, ...actions: LessonAction[]): GraphsState =>
  actions.reduce(graphsReducer, s)

/** Active trace: walk the given neighbor sequence (read-path / read-trace-far). */
const grWalk = (start: GraphsState, ...steps: string[]): GraphsState =>
  steps.reduce((cur, n) => graphsReducer(cur, { type: "select", letter: n }), start)

/** Build-the-line: draw the next `count` missing plan edges over the ghost. */
const grBuild = (start: GraphsState, count: number): GraphsState => {
  let cur = start
  for (let i = 0; i < count; i++) {
    if (!cur.buildLine) break
    const missing = missingPlanEdges(cur.buildLine.working, cur.buildLine.planAdj)
    if (missing.length === 0) break
    const [u, v] = missing[0]
    cur = graphsReducer(cur, { type: "rewire", from: u, to: v })
  }
  return cur
}

const GR_PRESETS: Preset<GraphsState>[] = [
  { id: "demo", label: "Demo · drag-inert", make: () => createGraphs(GR_SEED) },
  { id: "teach", label: "Teach · adjacency is data", make: () => grAt("teach") },
  { id: "read-list", label: "Read · connection list", make: () => grAt("read-list") },
  { id: "read-degree", label: "Read · degree", make: () => grAt("read-degree") },
  { id: "read-path", label: "Trace · A→D (idle)", make: () => grAt("read-path") },
  { id: "read-path-mid", label: "Trace · A→D (mid-walk)", make: () => grWalk(grAt("read-path"), "B") },
  { id: "read-trace-far", label: "Trace · A→F (idle)", make: () => grAt("read-trace-far") },
  { id: "read-trace-far-mid", label: "Trace · A→F (mid-walk)", make: () => grWalk(grAt("read-trace-far"), "C", "E") },
  { id: "match-list", label: "Match · picture→list", make: () => grAt("match-list") },
  { id: "draw-demo", label: "Draw · demo", make: () => grAt("draw-demo") },
  { id: "draw-edge", label: "Draw · missing edge (idle)", make: () => grAt("draw-edge") },
  {
    id: "draw-edge-drawn",
    label: "Draw · edge drawn (ready)",
    make: () => grRun(grAt("draw-edge"), { type: "rewire", from: "B", to: "D" }),
  },
  { id: "draw-transit", label: "Draw · transit (idle)", make: () => grAt("draw-transit") },
  {
    id: "draw-transit-drawn",
    label: "Draw · transit routed (ready)",
    make: () => grRun(grAt("draw-transit"), { type: "rewire", from: "C", to: "D" }),
  },
  { id: "build-the-line", label: "Build · line (idle, ghost)", make: () => grAt("build-the-line") },
  { id: "build-the-line-mid", label: "Build · line (mid over ghost)", make: () => grBuild(grAt("build-the-line"), 2) },
  { id: "build-the-line-solved", label: "Build · line (solved)", make: () => grBuild(grAt("build-the-line"), 8) },
  { id: "redraw-demo", label: "Redraw · same graph, new layout", make: () => grAt("redraw-demo") },
  { id: "same-graph", label: "Same graph?", make: () => grAt("same-graph") },
  { id: "tree-or-not", label: "Tree or graph?", make: () => grAt("tree-or-not") },
]

/* --------------------------- Intro canned states --------------------------- */

const INTRO_SEED = 7
const introAt = (variant: IntroVariant, beatId: string): IntroState =>
  resumeIntro(variant, { counters: {}, currentPart: beatId, completed: false }, INTRO_SEED)
const introDone = (variant: IntroVariant): IntroState =>
  resumeIntro(variant, { counters: {}, currentPart: "why", completed: true }, INTRO_SEED)
const introRun = (s: IntroState, ...actions: LessonAction[]): IntroState =>
  actions.reduce(introReducer, s)
const introSolve = (s: IntroState): IntroState => {
  const ans = currentAnswer(s)
  return ans ? introRun(s, { type: "select", letter: ans }, { type: "check" }) : s
}

const INTRO_PAGES_PRESETS: Preset<IntroState>[] = [
  { id: "welcome", label: "Welcome", make: () => introAt("pages", "welcome") },
  { id: "page-look", label: "Page 1 · phone", make: () => introAt("pages", "page-look") },
  { id: "page-why", label: "Page 2 · why", make: () => introAt("pages", "page-why") },
  { id: "page-jobs", label: "Page 3 · jobs", make: () => introAt("pages", "page-jobs") },
  { id: "store", label: "Q · store idle", make: () => introAt("pages", "store") },
  { id: "store-correct", label: "Q · correct", make: () => introSolve(introAt("pages", "store")) },
  {
    id: "store-nudge",
    label: "Q · nudge",
    make: () =>
      introRun(introAt("pages", "store"), { type: "select", letter: "sort" }, { type: "check" }),
  },
  { id: "why", label: "Q · why organize", make: () => introAt("pages", "why") },
  { id: "done", label: "Done", make: () => introDone("pages") },
]

/* --------------------------------- gallery --------------------------------- */

type Selection =
  | { kind: "screen"; story: ScreenStory }
  | {
      kind: "lab"
      id: GalleryLessonId
    }
  | {
      kind: "infra"
      id: InfraId
    }
  | { kind: "metrics"; id: MetricGroupId }
  | { kind: "page"; id: "progress" }
  | { kind: "transit" }
  | { kind: "splash" }

function selectionKey(sel: Selection): string {
  if (sel.kind === "screen") return `screen:${sel.story.id}`
  if (sel.kind === "infra") return `infra:${sel.id}`
  if (sel.kind === "metrics") return `metrics:${sel.id}`
  if (sel.kind === "page") return `page:${sel.id}`
  if (sel.kind === "transit") return "transit"
  if (sel.kind === "splash") return "splash"
  return `lab:${sel.id}`
}

function navTargetKey(target: GalleryNavTarget): string {
  if (target.kind === "infra") return `infra:${target.id}`
  if (target.kind === "metrics") return `metrics:${target.id}`
  if (target.kind === "page") return `page:${target.id}`
  return target.kind
}

function navTargetTitle(target: GalleryNavTarget): string | undefined {
  for (const group of GALLERY_NAV_GROUPS) {
    const item = group.items.find((entry) => navTargetKey(entry.target) === navTargetKey(target))
    if (item) return item.title
  }
  return undefined
}

function selectionTitle(sel: Selection): string {
  if (sel.kind === "screen") return sel.story.title
  if (
    sel.kind === "infra" ||
    sel.kind === "metrics" ||
    sel.kind === "page" ||
    sel.kind === "transit" ||
    sel.kind === "splash"
  )
    return navTargetTitle(sel) ?? sel.kind
  return GALLERY_LESSONS.find((l) => l.id === sel.id)?.title ?? sel.id
}

/**
 * Which collapsible sidebar group a selection lives in. Used to auto-expand that
 * group when its item is picked, without ever collapsing the others.
 */
function selectionGroupTitle(sel: Selection): string {
  if (sel.kind === "screen") return "Screens"
  if (sel.kind === "lab") return "Lessons"
  const key = selectionKey(sel)
  const group = GALLERY_NAV_GROUPS.find((g) =>
    g.items.some((item) => navTargetKey(item.target) === key),
  )
  return group?.title ?? "Screens"
}

const SIDEBAR_KEY = "willow.devgallery.sidebar-collapsed"
const SIDEBAR_WIDTH_KEY = "willow.devgallery.sidebar-width"

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1"
  } catch {
    return false
  }
}

function readSidebarWidth(): number {
  try {
    return clampSidebarWidth(Number(localStorage.getItem(SIDEBAR_WIDTH_KEY)))
  } catch {
    return DEFAULT_SIDEBAR_WIDTH
  }
}

/**
 * The frozen copy runs via `npm run gallery` (Vite `--mode frozen`, HMR off), so
 * it won't auto-refresh while another process edits files. We surface that with a
 * badge so it's obvious a manual reload is needed to re-sync to the latest source.
 * Detect it by mode: the main dev server is "development", the frozen copy
 * "frozen" (HMR being off means `import.meta.hot` can't tell them apart).
 */
const isFrozen = import.meta.env.MODE === "frozen"

/* ---------------------------- responsive preview --------------------------- */

type Viewport = "auto" | "mobile" | "desktop"

const VIEWPORT_KEY = "willow.devgallery.viewport"

const VIEWPORT_OPTIONS: { id: Viewport; label: string; Icon: typeof Monitor }[] = [
  { id: "auto", label: "Auto", Icon: MonitorSmartphone },
  { id: "mobile", label: "Mobile", Icon: Smartphone },
  { id: "desktop", label: "Desktop", Icon: Monitor },
]

function readViewport(): Viewport {
  try {
    const v = localStorage.getItem(VIEWPORT_KEY)
    if (v === "auto" || v === "mobile" || v === "desktop") return v
  } catch {
    // ignore
  }
  return "auto"
}

function ViewportToggle({
  value,
  onChange,
}: {
  value: Viewport
  onChange: (v: Viewport) => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-neutral-300 bg-neutral-50 p-0.5">
      {VIEWPORT_OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
            value === id
              ? "bg-neutral-900 text-white"
              : "text-neutral-600 hover:bg-neutral-200",
          )}
        >
          <Icon className="size-3.5" />
          <span className="hidden lg:inline">{label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * A real screen in an <iframe> so the app's window-based responsive layout (mobile
 * column vs DesktopShell, plus CSS `lg:`/`md:` classes) resolves against the frame
 * width, not the monitor's. "Auto" fills the pane so the preview matches whatever
 * you're viewing on; Mobile/Desktop force a width and the pane scrolls.
 */
function ScreenPreview({
  story,
  viewport,
  theme,
}: {
  story: ScreenStory
  viewport: Viewport
  theme: string
}) {
  const src = `/gallery.html?frame=screen:${story.id}&theme=${theme}`
  const width = viewport === "mobile" ? 390 : viewport === "desktop" ? 1280 : undefined
  return (
    <div className="flex h-full w-full justify-center overflow-auto">
      <iframe
        key={story.id}
        title={story.title}
        src={src}
        style={width ? { width } : undefined}
        className={cn(
          "h-full border border-neutral-300 bg-background",
          width ? "shrink-0 shadow-xl" : "w-full shadow-sm",
          viewport === "mobile" ? "rounded-[2.25rem]" : "rounded-xl",
        )}
      />
    </div>
  )
}

/**
 * Renders one lesson preset for the preview iframe
 * (`gallery.html?frame=lab:<id>:<preset>`). Keyed by lab id; each closure keeps
 * its module + presets concretely typed.
 */
const LESSON_FRAMES: Record<string, (presetId: string) => ReactNode> = {
  "intro-pages": (p) => (
    <LessonFrame module={introModule} presets={INTRO_PAGES_PRESETS} presetId={p} />
  ),
  sq: (p) => <LessonFrame module={stacksQueuesModule} presets={SQ_PRESETS} presetId={p} />,
  arrays: (p) => <LessonFrame module={arraysModule} presets={ARR_PRESETS} presetId={p} />,
  "linked-lists": (p) => (
    <LessonFrame module={linkedListsModule} presets={LL_PRESETS} presetId={p} />
  ),
  "hash-tables": (p) => (
    <LessonFrame module={hashTablesModule} presets={HT_PRESETS} presetId={p} />
  ),
  trees: (p) => <LessonFrame module={treesModule} presets={TR_PRESETS} presetId={p} />,
  heaps: (p) => {
    if (p === "er-look-final") return <ERLookFrame />
    const sample = HP_SEED_SAMPLE_BEATS.find((b) => b.id === p)
    if (sample) return <HeapsSeedSample part={sample.part} />
    return <LessonFrame module={heapsModule} presets={HP_PRESETS} presetId={p} />
  },
  graphs: (p) => <LessonFrame module={graphsModule} presets={GR_PRESETS} presetId={p} />,
}

/** Chip metadata per lab for the gallery chrome (the iframe shows the stage). */
const LESSON_CHIPS: Record<string, { id: string; label: string }[]> = {
  "intro-pages": INTRO_PAGES_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  sq: SQ_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  arrays: ARR_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  "linked-lists": LL_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  "hash-tables": HT_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  trees: TR_PRESETS.map((p) => ({ id: p.id, label: p.label })),
  heaps: [
    ...HP_PRESETS.map((p) => ({ id: p.id, label: p.label })),
    { id: "er-look-final", label: "ER look · refined" },
    ...HP_SEED_SAMPLE_BEATS.map((b) => ({ id: b.id, label: b.label })),
  ],
  graphs: GR_PRESETS.map((p) => ({ id: p.id, label: p.label })),
}

/**
 * A lesson lab. The section chips live here in the gallery chrome (full size),
 * while the selected preset renders in the same width-controlled iframe as
 * screens, so lessons get both the mobile and desktop renderings of the app.
 */
function LessonPreview({
  labId,
  viewport,
  theme,
}: {
  labId: string
  viewport: Viewport
  theme: string
}) {
  const chips = LESSON_CHIPS[labId] ?? []
  const [presetId, setPresetId] = useState(() => chips[0]?.id ?? "")
  const active = chips.some((c) => c.id === presetId) ? presetId : (chips[0]?.id ?? "")
  const src = `/gallery.html?frame=lab:${labId}:${active}&theme=${theme}`
  const width = viewport === "mobile" ? 390 : viewport === "desktop" ? 1280 : undefined
  return (
    <div className="flex h-full w-full flex-col items-center gap-3">
      <div className="flex w-full max-w-[680px] shrink-0 flex-wrap justify-center gap-1.5 px-2">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setPresetId(c.id)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              active === c.id
                ? "bg-lilac-strong text-white"
                : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 w-full flex-1 justify-center overflow-auto">
        <iframe
          key={active}
          title={`${labId}: ${active}`}
          src={src}
          style={width ? { width } : undefined}
          className={cn(
            "h-full border border-neutral-300 bg-background",
            width ? "shrink-0 shadow-xl" : "w-full shadow-sm",
            viewport === "mobile" ? "rounded-[2.25rem]" : "rounded-xl",
          )}
        />
      </div>
    </div>
  )
}

export function Gallery() {
  const { theme, toggle } = useTheme()
  const [selected, setSelected] = useState<Selection>({
    kind: "screen",
    story: SCREENS[0],
  })
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed)
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth)
  const [viewport, setViewport] = useState<Viewport>(readViewport)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const resizeStartRef = useRef<{ pointerX: number; width: number } | null>(null)
  const isNarrow = useMediaQuery("(max-width: 767px)")
  const key = selectionKey(selected)

  useEffect(() => {
    const previousTitle = document.title
    document.title = "Willow Development"
    return () => {
      document.title = previousTitle
    }
  }, [])

  // On phones the sidebar becomes an overlay; show it only when explicitly opened.
  const sidebarShown = isNarrow ? mobileNavOpen : !collapsed
  const progressNavGroup = GALLERY_NAV_GROUPS.find((group) => group.title === "Progress")
  const galleryNavGroups = GALLERY_NAV_GROUPS.filter((group) => group.title !== "Progress")

  // Each category expands/collapses independently. Picking an item auto-opens its
  // group but never closes the ones you already had open (the old behavior forced
  // a single active group open, which slammed the previous one shut).
  const activeGroup = selectionGroupTitle(selected)
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set([activeGroup]))
  const setGroupOpen = useCallback((title: string, open: boolean) => {
    setOpenGroups((prev) => {
      if (open === prev.has(title)) return prev
      const next = new Set(prev)
      if (open) next.add(title)
      else next.delete(title)
      return next
    })
  }, [])
  useEffect(() => {
    setOpenGroups((prev) => (prev.has(activeGroup) ? prev : new Set(prev).add(activeGroup)))
  }, [activeGroup])

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0")
    } catch {
      // localStorage may be unavailable; the toggle still works for the session.
    }
  }, [collapsed])

  useEffect(() => {
    try {
      localStorage.setItem(VIEWPORT_KEY, viewport)
    } catch {
      // ignore
    }
  }, [viewport])

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth))
    } catch {
      // ignore
    }
  }, [sidebarWidth])

  // Close the mobile overlay whenever the selection changes.
  useEffect(() => {
    setMobileNavOpen(false)
  }, [key])

  const resizeSidebar = useCallback((event: PointerEvent) => {
    const start = resizeStartRef.current
    if (!start) return
    setSidebarWidth(clampSidebarWidth(start.width + event.clientX - start.pointerX))
  }, [])

  const stopSidebarResize = useCallback(() => {
    resizeStartRef.current = null
    document.body.style.cursor = ""
    document.body.style.userSelect = ""
    window.removeEventListener("pointermove", resizeSidebar)
  }, [resizeSidebar])

  const startSidebarResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (isNarrow) return
      event.preventDefault()
      resizeStartRef.current = { pointerX: event.clientX, width: sidebarWidth }
      document.body.style.cursor = "col-resize"
      document.body.style.userSelect = "none"
      window.addEventListener("pointermove", resizeSidebar)
      window.addEventListener("pointerup", stopSidebarResize, { once: true })
      window.addEventListener("pointercancel", stopSidebarResize, { once: true })
    },
    [isNarrow, resizeSidebar, sidebarWidth, stopSidebarResize],
  )

  useEffect(() => stopSidebarResize, [stopSidebarResize])

  const hint =
    selected.kind === "lab"
      ? "Pick a state chip; switch Auto / Mobile / Desktop to preview it across platforms."
      : selected.kind === "metrics"
        ? "Presentational metric tiles, shown at phone width on the themed surface."
        : selected.kind === "page"
          ? "The assembled Progress page (mock data): populated and new-user, both tabs."
          : selected.kind === "splash"
            ? "The branded load-in. Replay to watch the timeline; it is clipped to the phone frame."
            : "Live app screen. Switch Auto / Mobile / Desktop to preview across platforms."

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-neutral-100 text-neutral-900">
      {/* sidebar */}
      {sidebarShown && (
        <>
          {isNarrow && (
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 z-40 bg-black/30"
            />
          )}
          <aside
            className={cn(
              "relative flex shrink-0 flex-col overflow-y-auto border-r border-neutral-200 bg-white",
              isNarrow ? "fixed inset-y-0 left-0 z-50 w-72 shadow-2xl" : "",
            )}
            style={isNarrow ? undefined : sidebarWidthStyle(sidebarWidth)}
          >
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold tracking-tight text-neutral-900">
                Willow Development
              </span>
            </div>
            <button
              type="button"
              onClick={() => (isNarrow ? setMobileNavOpen(false) : setCollapsed(true))}
              title="Hide sidebar"
              aria-label="Hide sidebar"
              className="rounded-md p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              <PanelLeftClose className="size-4" />
            </button>
          </div>
          <NavGroup
            title="Screens"
            active={selected.kind === "screen"}
            open={openGroups.has("Screens")}
            onOpenChange={(o) => setGroupOpen("Screens", o)}
          >
            {SCREENS.map((s) => (
              <NavItem
                key={s.id}
                active={key === `screen:${s.id}`}
                onClick={() => setSelected({ kind: "screen", story: s })}
              >
                {s.label}
              </NavItem>
            ))}
          </NavGroup>
          {progressNavGroup && (
            <NavGroup
              title={progressNavGroup.title}
              active={progressNavGroup.items.some((item) => navTargetKey(item.target) === key)}
              open={openGroups.has(progressNavGroup.title)}
              onOpenChange={(o) => setGroupOpen(progressNavGroup.title, o)}
            >
              {progressNavGroup.items.map((item) => (
                <NavItem
                  key={navTargetKey(item.target)}
                  active={navTargetKey(item.target) === key}
                  onClick={() => setSelected(item.target)}
                >
                  {item.label}
                </NavItem>
              ))}
            </NavGroup>
          )}
          <NavGroup
            title="Lessons"
            active={selected.kind === "lab"}
            open={openGroups.has("Lessons")}
            onOpenChange={(o) => setGroupOpen("Lessons", o)}
          >
            {GALLERY_LESSONS.map((l) => (
              <NavItem
                key={l.id}
                active={key === `lab:${l.id}`}
                onClick={() => setSelected({ kind: "lab", id: l.id })}
              >
                {l.label}
              </NavItem>
            ))}
          </NavGroup>
          {galleryNavGroups.map((group) => {
            const groupActive = group.items.some((item) => navTargetKey(item.target) === key)
            return (
              <NavGroup
                key={group.title}
                title={group.title}
                active={groupActive}
                open={openGroups.has(group.title)}
                onOpenChange={(o) => setGroupOpen(group.title, o)}
              >
                {group.items.map((item) => (
                  <NavItem
                    key={navTargetKey(item.target)}
                    active={navTargetKey(item.target) === key}
                    onClick={() => setSelected(item.target)}
                  >
                    {item.label}
                  </NavItem>
                ))}
              </NavGroup>
            )
          })}
          {!isNarrow && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              title="Drag to resize sidebar"
              onPointerDown={startSidebarResize}
              className="absolute inset-y-0 right-[-4px] z-10 w-2 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-lilac-strong/20"
            />
          )}
          </aside>
        </>
      )}

      {/* main */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-neutral-200 bg-white px-3 sm:gap-3">
          {!sidebarShown && (
            <button
              type="button"
              onClick={() => (isNarrow ? setMobileNavOpen(true) : setCollapsed(false))}
              title="Show sidebar"
              aria-label="Show sidebar"
              className="shrink-0 rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <PanelLeftOpen className="size-4" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="truncate text-sm font-semibold text-neutral-900">
              {selectionTitle(selected)}
            </span>
            <span className="hidden truncate text-xs font-medium text-neutral-400 lg:inline">
              {hint}
            </span>
          </div>
          {(selected.kind === "screen" || selected.kind === "lab") && (
            <ViewportToggle value={viewport} onChange={setViewport} />
          )}
          {isFrozen && (
            <span
              title="HMR is off on this copy. Refresh the tab to pull the latest changes."
              className="hidden shrink-0 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 sm:flex"
            >
              <span className="size-1.5 rounded-full bg-amber-500" />
              Frozen · refresh to sync
            </span>
          )}
          <button
            type="button"
            onClick={toggle}
            title={theme === "dark" ? "Switch to light" : "Switch to dark"}
            className="flex shrink-0 items-center gap-2 rounded-full border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 sm:px-3"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-6">
          <div key={key} className="h-full min-h-fit">
            {selected.kind === "screen" ? (
              <ScreenPreview
                story={selected.story}
                viewport={viewport}
                theme={theme}
              />
            ) : selected.kind === "infra" ? (
              selected.id === "flame" ? (
                <FlameLab />
              ) : selected.id === "array-skins" ? (
                <ArraySkinLab />
              ) : selected.id === "path" ? (
                <PathLab />
              ) : selected.id === "decay" ? (
                <DecayLab />
              ) : selected.id === "mastery-tree" ? (
                <MasteryTreeLab />
              ) : selected.id === "progress-metrics" ? (
                <ProgressMetricsLab />
              ) : selected.id === "retrieval" ? (
                <RetrievalLab />
              ) : selected.id === "nav-layouts" ? (
                <NavLab />
              ) : selected.id === "review-flow" ? (
                <ReviewFlowLab />
              ) : selected.id === "poly" ? (
                <AuthProvider>
                  <NavigationProvider initial={{ name: "poly-lab" }}>
                    <div className="h-full w-full overflow-auto bg-background">
                      <PolyLab />
                    </div>
                  </NavigationProvider>
                </AuthProvider>
              ) : (
                null
              )
            ) : selected.kind === "metrics" ? (
              <MetricsLab group={selected.id} />
            ) : selected.kind === "page" ? (
              <ProgressPageLab />
            ) : selected.kind === "transit" ? (
              <TransitLab />
            ) : selected.kind === "splash" ? (
              <SplashLab />
            ) : (
              <LessonPreview
                labId={selected.id}
                viewport={viewport}
                theme={theme}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function NavGroup({
  title,
  active,
  open,
  onOpenChange,
  children,
}: {
  title: string
  active: boolean
  /** Controlled expand state, so each group opens/closes on its own. */
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details
      className="group mt-2 px-2 pb-2"
      open={open}
      onToggle={(e) => onOpenChange((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center justify-between rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wide transition-colors",
          active ? "text-neutral-700" : "text-neutral-400 hover:bg-neutral-50 hover:text-neutral-600",
        )}
      >
        <span>{title}</span>
        <span className="text-[10px] text-neutral-300 transition-transform group-open:rotate-90">
          v
        </span>
      </summary>
      <div className="flex flex-col gap-0.5">{children}</div>
    </details>
  )
}

function NavItem({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors",
        active
          ? "bg-lilac-strong text-white"
          : "text-neutral-700 hover:bg-neutral-100",
      )}
    >
      {children}
    </button>
  )
}

/* --------------------------- array real-world skins ------------------------- */

/**
 * Side-by-side comparison for the Arrays A2 real-world beat: the same insert op
 * rendered as the abstract strip, the new spreadsheet skin, and the parking-lot
 * skin, with a Play toggle to fire the shift ripple. Pick one for beat 8.
 */
function ArraySkinLab() {
  const [reveal, setReveal] = useState(false)
  const cells = ["A", "B", "C", "D", "E"]
  const op: ArrayOp = { kind: "insert", index: 2, inserted: "X" }
  const cost = { word: "scales" as const, count: cells.length - op.index, unit: "rows moved" }
  const frames = shiftFrames(cells, op)
  const lastFrame = frames[frames.length - 1]

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2 pb-3">
        <p className="text-sm text-neutral-600">
          The same insert (X at index 2) in three skins. Play the shift, then pick the one to ship for beat 8.
        </p>
        <button
          type="button"
          onClick={() => setReveal((r) => !r)}
          className="shrink-0 rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-700"
        >
          {reveal ? "Reset" : "Play the insert"}
        </button>
      </div>
      <div className="flex flex-1 items-start justify-center gap-6 overflow-auto pb-4">
        <SkinCard label="Abstract strip" blurb="The core figure: contiguous cells + address ruler.">
          {reveal && lastFrame ? (
            <ArrayStrip mode="ripple" frame={lastFrame} opIndex={op.index} />
          ) : (
            <ArrayStrip mode="read" cells={cells} highlight={op.index} />
          )}
        </SkinCard>
        <SkinCard label="Spreadsheet (new)" blurb="A guest list: insert a row, the rows below slide down.">
          <SpreadsheetInsert cells={cells} op={op} reveal={reveal} />
        </SkinCard>
        <SkinCard label="Parking lot" blurb="Aerial bays: a car pulls in, the later cars roll forward.">
          <ParkingLot scene={{ kind: "shift", cars: cells, op, reveal, cost }} />
        </SkinCard>
      </div>
    </div>
  )
}

function SkinCard({
  label,
  blurb,
  children,
}: {
  label: string
  blurb: string
  children: ReactNode
}) {
  return (
    <div className="flex w-[340px] shrink-0 flex-col items-center gap-2">
      <span className="text-sm font-bold text-neutral-900">{label}</span>
      <span className="flex h-9 max-w-[320px] items-start text-center text-xs text-neutral-500">
        {blurb}
      </span>
      <div className="flex min-h-[360px] w-full items-center justify-center rounded-2xl border border-neutral-200 bg-background p-6">
        {children}
      </div>
    </div>
  )
}

/* ----------------------------- progress metrics ---------------------------- */

const COST_STYLES: Record<"FREE" | "CHEAP" | "COSTLY", string> = {
  FREE: "bg-success-soft text-success-foreground",
  CHEAP: "bg-warning-soft text-warning-foreground",
  COSTLY: "bg-danger-soft text-danger-foreground",
}

function CostPill({ cost }: { cost: "FREE" | "CHEAP" | "COSTLY" }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        COST_STYLES[cost],
      )}
    >
      {cost}
    </span>
  )
}

/**
 * Shared demo wrapper for one tile: a neutral spec card (name, cost pill, note)
 * whose children are the tile's state variants. Each variant renders on themed
 * `bg-background` at the real 390px phone width. Exported so the metric group
 * sections can drop tiles in as they are filled out in later tasks.
 */
export function TileDemo({
  name,
  cost,
  note,
  children,
}: {
  name: string
  cost: "FREE" | "CHEAP" | "COSTLY"
  note?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold text-neutral-900">{name}</span>
        <CostPill cost={cost} />
      </div>
      {note ? (
        <p className="text-xs leading-relaxed text-neutral-500">{note}</p>
      ) : null}
      <div className="flex flex-col gap-3">
        {Children.toArray(children).map((child, i) => (
          <div key={i} className="w-[390px] bg-background px-5 py-4">
            {child}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Scrollable neutral chrome holding a responsive grid of tile demos. */
function MetricsGrid({ children }: { children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto bg-neutral-100 p-6">
      <div
        style={{
          display: "grid",
          gap: 16,
          gridTemplateColumns: "repeat(auto-fit, minmax(390px, 1fr))",
        }}
      >
        {children}
      </div>
    </div>
  )
}

function MetricsGroupA() {
  return (
    <MetricsGrid>
      <TileDemo name="Overall accuracy" cost="FREE" note="Lifetime correct / attempted.">
        <OverallAccuracyTile {...fx.accuracyPopulated} />
        <OverallAccuracyTile {...fx.accuracyEmpty} />
      </TileDemo>
      <TileDemo name="Lifetime totals" cost="FREE" note="Total answers attempted and correct.">
        <LifetimeTotalsTile {...fx.lifetimePopulated} />
        <LifetimeTotalsTile {...fx.lifetimeEmpty} />
      </TileDemo>
      <TileDemo name="Lessons mastered" cost="FREE" note="Completed lessons out of total.">
        <LessonsMasteredTile {...fx.lessonsMasteredPopulated} />
        <LessonsMasteredTile {...fx.lessonsMasteredEmpty} />
      </TileDemo>
      <TileDemo name="Overall mastery" cost="FREE" note="Aggregate mastery across lessons.">
        <OverallMasteryTile {...fx.masteryPopulated} />
        <OverallMasteryTile {...fx.masteryEmpty} />
      </TileDemo>
      <TileDemo name="Streak" cost="FREE" note="Current and longest on-fire streak.">
        <StreakTile {...fx.streakPopulated} />
        <StreakTile {...fx.streakEmpty} />
      </TileDemo>
    </MetricsGrid>
  )
}

function MetricsGroupB() {
  return (
    <MetricsGrid>
      <TileDemo
        name="Activity heatmap"
        cost="COSTLY"
        note="Days practiced (needs per-day history in Stage 2)."
      >
        <ActivityHeatmapTile {...fx.heatmapPopulated} />
        <ActivityHeatmapTile {...fx.heatmapEmpty} />
      </TileDemo>
      <TileDemo
        name="Contribution calendar (GitHub-style)"
        cost="COSTLY"
        note="Full-year day map: week columns, month + weekday labels, Less/More legend. Scrolls horizontally; needs per-day history in Stage 2."
      >
        <ContributionCalendarTile {...fx.contributionsPopulated} />
        <ContributionCalendarTile {...fx.contributionsEmpty} />
      </TileDemo>
      <TileDemo
        name="Accuracy trend"
        cost="COSTLY"
        note="Accuracy across recent sessions (needs session history)."
      >
        <AccuracyTrendTile {...fx.accuracyTrendPopulated} />
        <AccuracyTrendTile {...fx.accuracyTrendEmpty} />
      </TileDemo>
      <TileDemo
        name="Mastery growth"
        cost="COSTLY"
        note="Cumulative mastery over time (needs snapshots)."
      >
        <MasteryGrowthTile {...fx.masteryGrowthPopulated} />
        <MasteryGrowthTile {...fx.masteryGrowthEmpty} />
      </TileDemo>
      <TileDemo
        name="Answers per day"
        cost="COSTLY"
        note="Daily answer volume (needs per-day counts)."
      >
        <AnswersPerDayTile {...fx.volumePopulated} />
        <AnswersPerDayTile {...fx.volumeEmpty} />
      </TileDemo>
      <TileDemo
        name="Last practiced"
        cost="CHEAP"
        note="Relative time since last practice (one timestamp)."
      >
        <LastPracticedTile
          {...fx.lastPracticedPopulated}
          now={(fx.lastPracticedPopulated.at ?? 0) + 2 * 86400000}
        />
        <LastPracticedTile {...fx.lastPracticedEmpty} />
      </TileDemo>
    </MetricsGrid>
  )
}

function MetricsGroupC() {
  return (
    <MetricsGrid>
      <TileDemo name="Achievements" cost="FREE" note="Earned and locked milestones.">
        <AchievementsTile {...fx.achievementsPopulated} />
        <AchievementsTile {...fx.achievementsEmpty} />
      </TileDemo>
      <TileDemo
        name="Personal bests"
        cost="FREE"
        note="Best streak and accuracy are derivable; best day needs per-day history."
      >
        <PersonalBestsTile {...fx.personalBestsPopulated} />
        <PersonalBestsTile {...fx.personalBestsEmpty} />
      </TileDemo>
      <TileDemo name="Level / XP" cost="FREE" note="XP from correct answers (100 XP per level).">
        <LevelProgressTile {...fx.levelPopulated} />
        <LevelProgressTile {...fx.levelEmpty} />
      </TileDemo>
      <TileDemo
        name="Weekly consistency"
        cost="COSTLY"
        note="Days active this week (needs per-day activity)."
      >
        <WeeklyConsistencyTile {...fx.weeklyConsistencyPopulated} />
        <WeeklyConsistencyTile {...fx.weeklyConsistencyEmpty} />
      </TileDemo>
    </MetricsGrid>
  )
}

function MetricsGroupD() {
  return (
    <MetricsGrid>
      <TileDemo
        name="Course rollup (single active course)"
        cost="FREE"
        note="One card per active course. Renders exactly the courses passed, never a phantom course."
      >
        <CourseRollupCard courses={fx.coursesSingle} />
      </TileDemo>
      <TileDemo
        name="Course rollup (multiple active courses)"
        cost="FREE"
        note="Scales to N active courses (mock data here; production passes only available courses)."
      >
        <CourseRollupCard courses={fx.coursesMulti} />
      </TileDemo>
      <TileDemo
        name="Course rollup (no active courses)"
        cost="FREE"
        note="Empty state when the learner has not entered a course."
      >
        <CourseRollupCard courses={fx.coursesEmpty} />
      </TileDemo>
      <TileDemo
        name="Course completion ring"
        cost="FREE"
        note="Compact completion ring for a single course."
      >
        <CourseCompletionRingTile
          title="Data Structures"
          completion={fx.coursesSingle[0].completion}
        />
        <CourseCompletionRingTile title="Data Structures" completion={0} />
      </TileDemo>
    </MetricsGrid>
  )
}

function MetricsLab({ group }: { group: "a" | "b" | "c" | "d" }) {
  if (group === "a") return <MetricsGroupA />
  if (group === "b") return <MetricsGroupB />
  if (group === "c") return <MetricsGroupC />
  return <MetricsGroupD />
}

/* ---------------------------- progress page ---------------------------- */

/** The six chosen tiles composed into the real ProgressMetrics view-model. */
const metricsPopulated: ProgressMetrics = {
  lessonsMastered: fx.lessonsMasteredPopulated,
  overallRetention: 0.78,
  streak: fx.streakPopulated,
  weeklyConsistency: fx.weeklyConsistencyPopulated,
  contributions: fx.contributionsPopulated,
  accuracyTrend: fx.accuracyTrendPopulated,
  answersPerDay: fx.volumePopulated,
}

const metricsEmpty: ProgressMetrics = {
  lessonsMastered: fx.lessonsMasteredEmpty,
  overallRetention: 1,
  streak: fx.streakEmpty,
  weeklyConsistency: fx.weeklyConsistencyEmpty,
  contributions: fx.contributionsEmpty,
  accuracyTrend: fx.accuracyTrendEmpty,
  answersPerDay: fx.volumeEmpty,
}

/**
 * The assembled Progress page (the real `ProgressDashboard`), shown populated and
 * in its new-user empty state side by side. Toggle the two tabs in each frame.
 */
function ProgressPageLab() {
  return (
    <div className="flex h-full flex-col items-stretch gap-6 overflow-auto p-2">
      {/* The dashboard reads window width for its layout, so render it full-width
          here (desktop two-column: willow sectioned right, stats down the left).
          For the phone layout use Screens -> Progress, which previews in a
          width-controlled iframe. */}
      {[
        { label: "Desktop \u00b7 populated", metrics: metricsPopulated },
        { label: "Desktop \u00b7 new user", metrics: metricsEmpty },
      ].map(({ label, metrics }) => (
        <div key={label} className="flex flex-col gap-2">
          <span className="text-sm font-bold text-neutral-900">{label}</span>
          <div className="rounded-2xl border border-border bg-background p-6">
            <ProgressDashboard metrics={metrics} />
          </div>
        </div>
      ))}
      <p className="text-xs text-neutral-500">
        Mobile layout: see Screens &rarr; Progress (width-controlled preview).
      </p>
    </div>
  )
}

/* ------------------------------- splash load-in ---------------------------- */

/**
 * The branded load-in in isolation. The Splash is `position: fixed`, so it is
 * clipped to the PhoneFrame (the frame is the containing block via `transform`).
 * Replay remounts it. The real hook honors the viewer's reduced-motion setting,
 * so a reduced-motion machine sees the instant handoff instead of the beat.
 */
function SplashLab() {
  const [runId, setRunId] = useState(0)
  const [done, setDone] = useState(false)
  return (
    <div className="flex h-full flex-col items-center gap-3">
      <button
        type="button"
        onClick={() => {
          setDone(false)
          setRunId((n) => n + 1)
        }}
        className="shrink-0 rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-700"
      >
        Replay
      </button>
      <PhoneFrame className="h-[860px] shrink-0">
        <div className="relative flex min-h-full items-center justify-center p-6 text-center">
          {done ? (
            <p className="text-sm text-muted-foreground">Handed off to the landing.</p>
          ) : (
            <Splash key={runId} onDone={() => setDone(true)} />
          )}
        </div>
      </PhoneFrame>
    </div>
  )
}
