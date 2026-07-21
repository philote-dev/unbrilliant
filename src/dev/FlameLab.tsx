import { useEffect, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import { Flame, comboToTier, type FlameTier } from "@/components/willow/Flame"
import { LessonTopBar } from "@/components/willow/LessonTopBar"

/* ==========================================================================
 * Flame streak — gallery visualization (dev only)
 *
 * Renders the REAL shipped flame + lesson top bar across every combo tier, so
 * this view always matches production. The flame tracks a lesson combo (correct
 * answers in a row), not a daily streak (that becomes the willow tree later).
 *
 *   combo 0–1  nothing
 *   combo 2–3  candle flame
 *   combo 4–5  droplet with an inner flame
 *   combo 6–9  max blaze
 *   combo 10+  inferno — bigger, and it consumes the progress bar
 * ======================================================================== */

const TIER_NOTE: Record<FlameTier, string> = {
  0: "nothing",
  1: "candle flame",
  2: "droplet + inner flame",
  3: "max blaze",
  4: "inferno · consumes the bar",
}

const COMBO_STEPS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 11]

function ComboChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "size-8 rounded-full text-sm font-semibold transition-colors",
        active ? "bg-lilac-strong text-white" : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300",
      )}
    >
      {children}
    </button>
  )
}

export function FlameLab() {
  const [combo, setCombo] = useState(2)
  const [auto, setAuto] = useState(false)
  const tier = comboToTier(combo)
  const filled = Math.min(6, Math.max(1, Math.round(combo / 2)))

  useEffect(() => {
    if (!auto) return
    const id = setInterval(() => {
      setCombo((c) => {
        const i = COMBO_STEPS.indexOf(c)
        return COMBO_STEPS[(i + 1) % COMBO_STEPS.length]
      })
    }, 1300)
    return () => clearInterval(id)
  }, [auto])

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto bg-neutral-100 p-6">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-lg font-bold text-neutral-900">Flame streak</h1>
          <p className="mt-0.5 text-sm text-neutral-600">
            The shipped flame at each combo tier. Lights at 2, grows at 4 and 6, and erupts into the
            inferno at 10, which consumes the progress bar. Auto-play to watch it grow and flow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-neutral-400">Combo</span>
            {COMBO_STEPS.map((n) => (
              <ComboChip key={n} active={combo === n} onClick={() => { setAuto(false); setCombo(n) }}>
                {n}
              </ComboChip>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAuto((a) => !a)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              auto ? "bg-lilac-strong text-white" : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300",
            )}
          >
            {auto ? "Stop" : "Auto-play"}
          </button>

          <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-neutral-600 shadow-sm">
            tier {tier} · {TIER_NOTE[tier]}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="text-sm font-bold text-neutral-900">Flame · zoomed</span>
          <p className="text-xs leading-relaxed text-neutral-500" style={{ minHeight: 32 }}>
            The icon itself, large. Watch the tip and edges flow, and the shape grow between tiers.
          </p>
          <div className="flex items-center justify-center rounded-xl border border-border bg-background" style={{ height: 220 }}>
            <Flame tier={tier} size={120} />
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="text-sm font-bold text-neutral-900">In the lesson top bar</span>
          <p className="text-xs leading-relaxed text-neutral-500" style={{ minHeight: 32 }}>
            How it reads in context. At combo 10 the flame grows and a row of fire consumes the bar.
          </p>
          <div className="flex items-center rounded-xl border border-border bg-background px-4" style={{ height: 220 }}>
            <LessonTopBar totalParts={6} filledParts={filled} tier={tier} onClose={() => {}} className="w-full" />
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-4">
        <span className="text-sm font-bold text-neutral-900">Tiers</span>
        <div className="mt-2 flex flex-col gap-1.5">
          {([1, 2, 3, 4] as FlameTier[]).map((t) => (
            <div key={t} className="flex items-center gap-3 text-xs text-neutral-600">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                <Flame tier={t} size={24} />
              </span>
              <span className="w-28 font-medium text-neutral-800">
                {t === 1 ? "combo 2–3" : t === 2 ? "combo 4–5" : t === 3 ? "combo 6–9" : "combo 10+"}
              </span>
              <span>{TIER_NOTE[t]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
