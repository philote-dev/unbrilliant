import { useState } from "react"

import { cn } from "@/lib/utils"
// The real production willow, used for the dark-mode "plate vs cutout" comparison
// below (the inlined MasteryWillow in this file drives the growth/decay scrubbers).
import { MasteryWillow as MasteryWillowReal } from "@/components/willow/MasteryWillow"

/* ==========================================================================
 * Mastery willow (spiky POV) - design lab (dev only)
 *
 * The willow stands for the learner's whole journey across the app. It is the
 * brand reference artwork: seven painterly frames from sprout to full willow,
 * exported glow-free as small webp (~2-40KB each). The tree is the frame at each
 * stage and crossfades between frames as lessons accrue, so growth is smooth and
 * cheap to ship. The lilac glow + sparkles are a coded overlay (not baked in),
 * so they animate and scale with the tree's vigor. Retention (deprogression)
 * fades + yellows the canopy and dims the glow, without changing the stage.
 *
 * Nothing here is wired to real progress yet; this is the visual to lock.
 * ======================================================================== */

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const clamp01 = (x: number) => clamp(x, 0, 1)

/** deterministic rng so decay scatter is stable per render */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Lifelong horizon (placeholder for the app's full lesson count). */
const HORIZON = 90

interface Frame {
  label: string
  blurb: string
  src: string
}

/* Nine growth frames in increasing fullness; the last is the full reference
 * willow. `g2b`/`g5b` are the generated in-between stages, so with the eight-lesson
 * course there is one accurate frame per completed-count and no blending. */
const FRAMES: Frame[] = [
  { label: "Sprout", blurb: "Your first lesson breaks ground.", src: "/willow-g1.webp" },
  { label: "Sapling", blurb: "A slender stem, finding the light.", src: "/willow-g2.webp" },
  { label: "Young", blurb: "Leaves unfurl on a small willow.", src: "/willow-g2b.webp" },
  { label: "Taking shape", blurb: "The little crown takes shape.", src: "/willow-g3.webp" },
  { label: "Half grown", blurb: "The crown fills out.", src: "/willow-g4.webp" },
  { label: "Growing", blurb: "Wide and draping now.", src: "/willow-g5.webp" },
  { label: "Maturing", blurb: "Fuller every week.", src: "/willow-g5b.webp" },
  { label: "Nearly full", blurb: "Branches weeping, almost there.", src: "/willow-g6.webp" },
  { label: "Full", blurb: "A grand willow, a lifetime of learning.", src: "/willow-g7.webp" },
]

const atOf = (i: number) => Math.round((i * HORIZON) / (FRAMES.length - 1))

/** The single frame for a lesson count: snap to the nearest stage (no blending). */
function frameIndexFor(done: number): number {
  const d = clamp(done, 0, HORIZON)
  return clamp(Math.round((d / HORIZON) * (FRAMES.length - 1)), 0, FRAMES.length - 1)
}

function frameFor(done: number): Frame {
  return FRAMES[frameIndexFor(done)]
}

/* ------------------------------ coded glow -------------------------------- */

const SPARKS = [
  { x: 79, y: 26, s: 11, d: 0 },
  { x: 89, y: 40, s: 7, d: 0.9 },
  { x: 72, y: 49, s: 6, d: 1.7 },
  { x: 85, y: 58, s: 9, d: 0.5 },
  { x: 93, y: 31, s: 5, d: 1.3 },
]

/** Soft lilac glow + twinkling sparkles, overlaid on the artwork (not baked in). */
function CanopyGlow({ intensity }: { intensity: number }) {
  if (intensity <= 0.02) return null
  return (
    <div className="wt-glow" style={{ position: "absolute", inset: 0, opacity: intensity, pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(closest-side at 79% 36%, color-mix(in srgb, var(--lilac-strong) 26%, transparent), transparent 72%)",
        }}
      />
      {SPARKS.map((p, i) => (
        <svg
          key={i}
          className="wt-spark"
          viewBox="-5 -5 10 10"
          fill="var(--lilac-strong)"
          style={{ position: "absolute", left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${p.d}s` }}
        >
          <path d="M0,-5 L1.2,-1.2 L5,0 L1.2,1.2 L0,5 L-1.2,1.2 L-5,0 L-1.2,-1.2 Z" />
        </svg>
      ))}
      <style>{`
        .wt-spark { transform: translate(-50%, -50%); transform-origin: center; animation: wt-twinkle 3.4s ease-in-out infinite; }
        @keyframes wt-twinkle {
          0%, 100% { opacity: 0.2; transform: translate(-50%, -50%) scale(0.65); }
          50% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }
        @media (prefers-reduced-motion: reduce) { .wt-spark { animation: none; opacity: 0.8; } }
      `}</style>
    </div>
  )
}

/* ------------------------------ coded decay ------------------------------- */

/* Branch spots over the canopy (viewBox 0..100 x, 0..67 y), ordered so a couple
 * go autumn first and the rest follow as neglect deepens. */
const DECAY_SPOTS = [
  { x: 33, y: 32 },
  { x: 66, y: 30 },
  { x: 49, y: 21 },
  { x: 24, y: 40 },
  { x: 75, y: 38 },
  { x: 41, y: 41 },
  { x: 59, y: 43 },
  { x: 37, y: 24 },
  { x: 63, y: 24 },
  { x: 50, y: 34 },
  { x: 28, y: 29 },
  { x: 71, y: 47 },
]
const AUTUMN = ["#e6c14a", "#d99a3a", "#c2702c"]
const DLEAF = "M0 -1.7 C0.8 -0.9 0.7 0.9 0 1.7 C-0.7 0.9 -0.8 -0.9 0 -1.7 Z"

/**
 * Progressive autumn decay overlaid on the canopy: as retention falls, leaves on
 * a couple branches turn yellow, then orange, spreading branch by branch, with a
 * few drifting to the ground when long abandoned. Coded (not baked) so it tracks
 * retention continuously.
 */
function CanopyDecay({ amount }: { amount: number }) {
  const a = clamp01((amount - 0.06) / 0.94)
  if (a <= 0) return null
  const shown = Math.round(a * DECAY_SPOTS.length)
  const rand = rng(4242)
  const leaves: { x: number; y: number; r: number; s: number; fill: string }[] = []

  for (let i = 0; i < shown; i++) {
    const spot = DECAY_SPOTS[i]
    const k = 3 + Math.round(rand() * 2)
    for (let j = 0; j < k; j++) {
      // earlier branches + deeper neglect skew from yellow toward orange/rust
      const warm = clamp01(a * 0.8 + rand() * 0.4)
      const ci = warm > 0.72 ? 2 : warm > 0.4 ? 1 : 0
      leaves.push({
        x: spot.x + (rand() - 0.5) * 8,
        y: spot.y + (rand() - 0.5) * 7,
        r: rand() * 360,
        s: 0.85 + rand() * 0.5,
        fill: AUTUMN[ci],
      })
    }
  }

  // a few leaves drift to the ground once long abandoned
  if (a > 0.45) {
    const fell = Math.round((a - 0.45) * 10)
    for (let i = 0; i < fell; i++) {
      leaves.push({
        x: 30 + rand() * 42,
        y: 60 + rand() * 4,
        r: rand() * 360,
        s: 0.9 + rand() * 0.4,
        fill: AUTUMN[1 + Math.round(rand())],
      })
    }
  }

  return (
    <svg viewBox="0 0 100 67" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 2, pointerEvents: "none" }}>
      {leaves.map((l, i) => (
        <path key={i} d={DLEAF} fill={l.fill} opacity={0.9} transform={`translate(${l.x} ${l.y}) rotate(${l.r}) scale(${l.s})`} />
      ))}
    </svg>
  )
}

/* -------------------------------- the tree -------------------------------- */

function MasteryWillow({
  lessonsDone,
  retention = 1,
  width = 320,
  glow = true,
  className,
}: {
  lessonsDone: number
  /** 0..1 memory strength; below 1 the canopy fades + yellows (deprogression) */
  retention?: number
  width?: number
  glow?: boolean
  className?: string
}) {
  const idx = frameIndexFor(lessonsDone)
  const health = clamp01(retention)
  const growth = clamp01(lessonsDone / HORIZON)
  // a mild global dulling; the visible decay signal is the autumn overlay
  const filter = `saturate(${(0.62 + 0.38 * health).toFixed(2)}) sepia(${((1 - health) * 0.2).toFixed(2)})`
  const overall = 0.82 + 0.18 * health
  const glowIntensity = glow ? (0.35 + 0.65 * growth) * health ** 1.3 : 0

  return (
    <div
      className={cn("willow-plate select-none", className)}
      style={{ width }}
      role="img"
      aria-label={`Mastery willow, ${FRAMES[idx].label.toLowerCase()}`}
    >
      <div className="relative" style={{ width: "100%", aspectRatio: "1024 / 683" }}>
        <img
          key={FRAMES[idx].src}
          src={FRAMES[idx].src}
          alt=""
          draggable={false}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: overall, filter, transition: "opacity 200ms ease" }}
        />
        <CanopyDecay amount={1 - health} />
        <CanopyGlow intensity={glowIntensity} />
      </div>
    </div>
  )
}

/* ------------------------------- the lab ---------------------------------- */

function FrameCard({ i }: { i: number }) {
  const f = FRAMES[i]
  const at = atOf(i)
  return (
    <div className="flex w-[210px] shrink-0 flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-3">
      <div className="flex items-center justify-center">
        <MasteryWillow lessonsDone={at} width={184} />
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-bold text-neutral-900">{f.label}</span>
        <span className="text-[11px] tabular-nums text-neutral-500">{at === 0 ? "start" : `${at} lessons`}</span>
      </div>
    </div>
  )
}

function DecayCard({ label, retention }: { label: string; retention: number }) {
  return (
    <div className="flex w-[210px] shrink-0 flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-3">
      <div className="flex items-center justify-center">
        <MasteryWillow lessonsDone={HORIZON} retention={retention} width={184} />
      </div>
      <span className="text-sm font-bold text-neutral-900">{label}</span>
    </div>
  )
}

export function MasteryTreeLab() {
  const [done, setDone] = useState(HORIZON)
  const frame = frameFor(done)
  const nextIdx = FRAMES.findIndex((_, i) => atOf(i) > done)

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-neutral-100 p-6">
      <div>
        <h1 className="text-lg font-bold text-neutral-900">Mastery willow (spiky POV)</h1>
        <p className="mt-0.5 max-w-2xl text-sm text-neutral-600">
          One willow for the whole app, grown by every lesson you finish. It is the
          brand artwork: seven painterly frames (tiny webp) that crossfade as you
          progress. The glow and sparkles are a coded overlay, not baked into the
          art, so they animate and scale with the tree. When memory fades, the
          canopy dries and yellows and the glow dims: deprogression you can see,
          with no relocking.
        </p>
      </div>

      {/* interactive hero: scrub the whole lifelong journey */}
      <div className="flex flex-col gap-4 rounded-3xl border border-neutral-200 bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center justify-center">
          <MasteryWillow lessonsDone={done} width={360} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-neutral-900">{frame.label}</span>
            <span className="text-sm tabular-nums text-neutral-500">{done} lessons</span>
          </div>
          <p className="text-sm text-neutral-600">{frame.blurb}</p>
          <input
            type="range"
            min={0}
            max={HORIZON}
            value={done}
            onChange={(e) => setDone(Number(e.target.value))}
            className="w-full accent-[var(--lilac-strong)]"
            aria-label="Lessons completed"
          />
          <div className="flex items-center justify-between text-[11px] text-neutral-500">
            <span>sprout</span>
            <span>{nextIdx > 0 ? `${atOf(nextIdx) - done} to ${FRAMES[nextIdx].label}` : "fully grown"}</span>
            <span>full</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDone((d) => Math.max(0, d - 1))}
              className="rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              - lesson
            </button>
            <button
              type="button"
              onClick={() => setDone((d) => Math.min(HORIZON, d + 1))}
              className="rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              + lesson
            </button>
            <button
              type="button"
              onClick={() => setDone(HORIZON)}
              className="rounded-lg border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              jump to full
            </button>
          </div>
        </div>
      </div>

      {/* the seven growth frames */}
      <div>
        <h2 className="mb-2 text-sm font-semibold text-neutral-700">Growth frames</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {FRAMES.map((_, i) => (
            <FrameCard key={i} i={i} />
          ))}
        </div>
      </div>

      {/* decay on the full willow */}
      <div>
        <h2 className="mb-2 text-sm font-semibold text-neutral-700">Retention (deprogression)</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
          <DecayCard label="Fresh" retention={1} />
          <DecayCard label="Slipping" retention={0.75} />
          <DecayCard label="Fading" retention={0.5} />
          <DecayCard label="Rusty" retention={0.3} />
          <DecayCard label="Abandoned" retention={0.12} />
        </div>
        <p className="mt-2 max-w-2xl text-xs text-neutral-500">
          Left to right: as memory fades, a couple of branches turn yellow, then
          more turn yellow and orange and a few fall, branch by branch. The earned
          stage holds and the glow dims; a learner sees they&apos;ve fallen behind
          without losing a thing.
        </p>
      </div>

      {/* The dark-mode question, both options side by side: keep the watercolor on
          a light "plate", or cut the paper out and brighten the tree so it sits
          directly on the dark background. Both render the real <MasteryWillow>. */}
      <div>
        <h2 className="mb-2 text-sm font-semibold text-neutral-700">Dark mode: two options</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="dark overflow-hidden rounded-2xl border border-neutral-800 bg-background p-7">
            <MasteryWillowReal
              variant="plate"
              lessonsDone={HORIZON}
              totalLessons={HORIZON}
              width={300}
              className="mx-auto"
            />
            <p className="mt-5 text-center text-xs font-medium text-muted-foreground">
              White plate around the tree
            </p>
          </div>
          <div className="dark overflow-hidden rounded-2xl border border-neutral-800 bg-background p-7">
            <MasteryWillowReal
              variant="cutout"
              lessonsDone={HORIZON}
              totalLessons={HORIZON}
              width={300}
              className="mx-auto"
            />
            <p className="mt-5 text-center text-xs font-medium text-muted-foreground">
              Cutout on the dark background
            </p>
          </div>
        </div>
        <p className="mt-2 max-w-2xl text-xs text-neutral-500">
          Left keeps the watercolor on its light paper (a lit plate in dark mode).
          Right removes the paper and brightens the canopy so the tree sits straight
          on the dark theme; it trades the airy paper glow for higher contrast.
        </p>

        {/* reference: the same plate on the light page */}
        <div className="light mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-background p-7">
          <MasteryWillowReal
            variant="plate"
            lessonsDone={HORIZON}
            totalLessons={HORIZON}
            width={300}
            className="mx-auto"
          />
          <p className="mt-5 text-center text-xs font-medium text-muted-foreground">
            For reference: the plate in light mode
          </p>
        </div>
      </div>
    </div>
  )
}
