import { useState, type CSSProperties, type ReactNode } from "react"
import { Check, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useTheme } from "@/lib/theme"
import { RewireSurface } from "@/components/rewire/RewireSurface"
import {
  addEdge,
  edgeKey,
  normalizeEdge,
  removeEdge,
  type Adjacency,
  type Edge,
  type NodeId,
  type Pt,
} from "@/features/lesson/graphsEngine"
import { AdjacencyPanel } from "@/lessons/graphs/AdjacencyPanel"
import { SubwayMap } from "@/lessons/graphs/SubwayMap"
import { type TransitLine } from "@/lessons/graphs/transitData"

/**
 * The metro draw beat in its two chosen coats: DAY (a real city in daylight) and
 * NIGHT (the same city after dark). They are the SAME playable question (loop
 * A-B-C-D-E + branches F off B, G off D, with the C-D edge missing) under two
 * skins. The live beat picks its skin from the app theme: Day in light, Night in
 * dark, so the map dresses itself for the time of day. Everything here is
 * decoration over the engine's adjacency; the route list (text) is the data.
 */

const NET_NODES: NodeId[] = ["A", "B", "C", "D", "E", "F", "G"]
const NET_ADJ: Adjacency = {
  A: ["B", "E"],
  B: ["A", "C", "F"],
  C: ["B", "D"],
  D: ["C", "E", "G"],
  E: ["A", "D"],
  F: ["B"],
  G: ["D"],
}
const MISSING: Edge = normalizeEdge("C", "D")
const NET_SHOWN: Adjacency = removeEdge(NET_ADJ, "C", "D")

/** Asymmetric metro layout (SubwayMap 300x300). Stations are offset so most edges
 *  route as ONE clean bend: a long horizontal or vertical run, then a single 45
 *  degree diagonal into the stop. Clear H / diagonal / V segments, no squiggle. */
const LAYOUT: Record<NodeId, Pt> = {
  F: { x: 48, y: 45 },
  B: { x: 120, y: 110 },
  A: { x: 55, y: 200 },
  E: { x: 180, y: 240 },
  C: { x: 225, y: 65 },
  D: { x: 265, y: 170 },
  G: { x: 285, y: 260 },
}

/** The three demo lines (the crossing structure), tinted for a given skin. */
const cityTracks = (red: string, blue: string, green: string): TransitLine[] => [
  { id: "r", name: "Red", color: red, path: ["F", "B", "A", "E"] },
  { id: "b", name: "Blue", color: blue, path: ["B", "C", "D"] },
  { id: "g", name: "Green", color: green, path: ["E", "D", "G"] },
]

/* --------------------------------- backdrops --------------------------------- */

const RIVER = "M-12 84 C 70 60 92 150 168 138 C 232 128 250 214 320 188"

/** A grid of soft city blocks (daytime rooftops). */
function Blocks({
  x,
  y,
  cols,
  rows,
  fill,
  size = 12,
  gap = 5,
}: {
  x: number
  y: number
  cols: number
  rows: number
  fill: string
  size?: number
  gap?: number
}) {
  const cells: ReactNode[] = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      cells.push(
        <rect
          key={`${r}-${c}`}
          x={x + c * (size + gap)}
          y={y + r * (size + gap)}
          width={size}
          height={size}
          rx={2}
          fill={fill}
        />,
      )
  return <g>{cells}</g>
}

/** A facade of lit / dark windows for a night tower. */
function Windows({ x, y, cols, rows }: { x: number; y: number; cols: number; rows: number }) {
  const dots: ReactNode[] = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      dots.push(
        <rect
          key={`${r}-${c}`}
          x={x + c * 11}
          y={y + r * 11}
          width={3.5}
          height={3.5}
          rx={0.6}
          fill={(r * 7 + c * 3) % 4 === 0 ? "#ffd56b" : "#27324f"}
        />,
      )
  return <g>{dots}</g>
}

function DayCityBackdrop() {
  return (
    <g>
      <path d={RIVER} fill="none" stroke="#bcdcf2" strokeWidth={24} strokeLinecap="round" />
      <path d="M-6 256 Q 64 244 118 274 L 118 312 L -6 312 Z" fill="#bcdcf2" />
      <rect x={204} y={34} width={78} height={50} rx={16} fill="#cfe6c2" />
      <rect x={30} y={150} width={52} height={44} rx={13} fill="#cfe6c2" />
      <rect x={150} y={154} width={132} height={120} rx={22} fill="#efe6d6" opacity={0.55} />
      <Blocks x={30} y={34} cols={3} rows={2} fill="#e7e2d4" />
      <Blocks x={200} y={210} cols={3} rows={2} fill="#e7e2d4" />
    </g>
  )
}

function NightCityBackdrop() {
  return (
    <g>
      <path d={RIVER} fill="none" stroke="#16233f" strokeWidth={24} strokeLinecap="round" />
      <rect x={26} y={32} width={66} height={52} rx={6} fill="#15203a" />
      <rect x={200} y={32} width={78} height={48} rx={6} fill="#131c33" />
      <rect x={198} y={206} width={80} height={60} rx={6} fill="#15203a" />
      <Windows x={32} y={38} cols={5} rows={4} />
      <Windows x={206} y={38} cols={6} rows={3} />
      <Windows x={204} y={212} cols={6} rows={4} />
    </g>
  )
}

/* ----------------------------------- skins ----------------------------------- */

interface MetroSkin {
  id: "day" | "night"
  /** App theme this skin pairs with (used to pin the side-by-side previews). */
  theme: "light" | "dark"
  /** The poster card behind the whole beat. */
  bg: string
  cardBorder: string
  /** Text on the card. */
  ink: string
  sub: string
  /** Map base + line casing, the city art behind the lines, and the line colors. */
  paper: string
  backdrop: ReactNode
  tracks: TransitLine[]
  /** Roundel (route-colored ring + bar). */
  ring: string
  bar: string
  /** The "1 gap" network-status badge. */
  statusBg: string
  statusInk: string
  /** The ink, sign-style primary button + the quiet secondary outline. */
  btnBg: string
  btnInk: string
  btnBorder: string
  /** Masthead copy. */
  title: string
  eyebrow: string
}

const DAY: MetroSkin = {
  id: "day",
  theme: "light",
  bg: "linear-gradient(180deg,#eef1f5,#e3e9f1)",
  cardBorder: "#dbe1ea",
  ink: "#1f2430",
  sub: "#5c6577",
  paper: "#f7f2ea",
  backdrop: <DayCityBackdrop />,
  tracks: cityTracks("#ef5350", "#1aa7e0", "#16b08a"),
  ring: "#ef5350",
  bar: "#1aa7e0",
  statusBg: "#1f2430",
  statusInk: "#f7f2ea",
  btnBg: "#1f2430",
  btnInk: "#f7f2ea",
  btnBorder: "#d3dae4",
  title: "City Metro",
  eyebrow: "Network planning",
}

const NIGHT: MetroSkin = {
  id: "night",
  theme: "dark",
  bg: "linear-gradient(180deg,#0c1222,#080d18)",
  cardBorder: "#1c2742",
  ink: "#e7ecf5",
  sub: "#9aa6c2",
  paper: "#0c1222",
  backdrop: <NightCityBackdrop />,
  tracks: cityTracks("#ff6b6b", "#38bdf8", "#34d399"),
  ring: "#ff6b6b",
  bar: "#38bdf8",
  statusBg: "#e7ecf5",
  statusInk: "#0c1222",
  btnBg: "#e7ecf5",
  btnInk: "#0c1222",
  btnBorder: "#283450",
  title: "Night Network",
  eyebrow: "Last trains",
}

export function TransitLab() {
  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="px-2 pt-1">
        <h3 className="text-base font-bold text-neutral-900">Metro skin · Day &amp; Night</h3>
        <p className="max-w-[680px] pt-1 text-sm text-neutral-600">
          The playable draw beat in the two chosen coats. The live beat follows the app theme: Day in
          light, Night in dark (toggle top-right to watch it switch). The pair below is pinned so you
          can compare both at once; each one is fully playable.
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-9 px-2 pb-12 pt-6">
        <section className="flex flex-col gap-2" data-testid="live-beat">
          <SectionLabel>Live · follows the app theme</SectionLabel>
          <MetroSkinDemo />
        </section>

        <section className="flex flex-col gap-2">
          <SectionLabel>Both skins, side by side</SectionLabel>
          <div className="flex flex-wrap items-start gap-8">
            <div className="light" data-testid="pinned-day">
              <MetroSkinDemo skin={DAY} />
            </div>
            <div className="dark" data-testid="pinned-night">
              <MetroSkinDemo skin={NIGHT} />
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
      {children}
    </span>
  )
}

/* ------------------------------ playable question ------------------------------ */

type Feedback = "idle" | "correct" | "fail"

/**
 * The full skinned draw question, dressed as a City Metro "network planning"
 * situation: a transit masthead (roundel + wordmark + status badge), the map as a
 * poster on the card, the route list framed as "the plan", and ink, sign-style
 * actions with in-service feedback. The verdict is still the same deterministic
 * C-D draw; only the surrounding UI is the metro. With no `skin` prop it follows
 * the app theme (Day in light, Night in dark); pass `skin` to pin one.
 */
export function MetroSkinDemo({ skin: skinProp }: { skin?: MetroSkin }) {
  const { theme } = useTheme()
  const skin = skinProp ?? (theme === "dark" ? NIGHT : DAY)

  const [pending, setPending] = useState<Edge | null>(null)
  const [feedback, setFeedback] = useState<Feedback>("idle")
  const working = pending ? addEdge(NET_SHOWN, pending[0], pending[1]) : NET_SHOWN
  const isCorrect = pending != null && edgeKey(pending[0], pending[1]) === edgeKey("C", "D")
  const terminal = feedback === "correct"

  const onRewire = (from: string, to: string) => {
    if (terminal || from === to) return
    setPending(normalizeEdge(from, to))
    setFeedback("idle")
  }
  const reset = () => {
    setPending(null)
    setFeedback("idle")
  }

  return (
    <div
      data-testid={`metro-skin-demo-${skin.id}`}
      className="flex w-[390px] shrink-0 flex-col gap-3 rounded-[2rem] px-5 pb-6 pt-5 shadow-2xl"
      style={{ background: skin.bg, border: `1px solid ${skin.cardBorder}` }}
    >
      <Masthead skin={skin} terminal={terminal} />
      <LineRibbon skin={skin} />

      <h2 className="text-[15px] font-bold leading-snug" style={{ color: skin.ink }}>
        The route list is the plan. One stop pair is in the list but not laid on the map yet, drag
        between those stops to route it.
      </h2>

      <RewireSurface
        legalTargets={new Set(NET_NODES)}
        onRewire={onRewire}
        label="Route the missing track by dragging between two stops"
        className="flex w-full justify-center"
      >
        <SubwayMap
          mode="draw"
          fill
          nodes={NET_NODES}
          adj={working}
          layout={LAYOUT}
          variant="diagrammatic"
          lines={skin.tracks}
          marker="node"
          labels="none"
          paper={skin.paper}
          backdrop={skin.backdrop}
          pendingEdge={pending}
          missingEdge={MISSING}
          terminal={terminal}
        />
      </RewireSurface>

      <AdjacencyPanel
        nodes={NET_NODES}
        adj={NET_ADJ}
        transit
        title={"Route list \u00b7 the plan"}
        highlightNodes={feedback === "correct" ? ["C", "D"] : undefined}
        className="mx-auto"
      />

      <Legend skin={skin} />

      <MetroFooter
        skin={skin}
        feedback={feedback}
        canCheck={pending != null}
        onCheck={() => setFeedback(isCorrect ? "correct" : "fail")}
        onReset={reset}
      />
    </div>
  )
}

/** Transit masthead: roundel + wordmark + a live network-status badge. */
function Masthead({ skin, terminal }: { skin: MetroSkin; terminal: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <Roundel skin={skin} />
        <div className="leading-tight">
          <p className="text-[15px] font-extrabold tracking-tight" style={{ color: skin.ink }}>
            {skin.title}
          </p>
          <p
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: skin.sub }}
          >
            {skin.eyebrow}
          </p>
        </div>
      </div>
      <span
        className="rounded-full px-3 py-1 text-[11px] font-bold"
        style={
          terminal
            ? { background: "#1f9d57", color: "#fff" }
            : { background: skin.statusBg, color: skin.statusInk }
        }
      >
        {terminal ? "In service" : "1 gap"}
      </span>
    </div>
  )
}

/** A line ribbon from the network's own three colors: one masthead rule. */
function LineRibbon({ skin }: { skin: MetroSkin }) {
  const [r, b, g] = skin.tracks
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full">
      <span className="flex-[3]" style={{ background: r.color }} />
      <span className="flex-[2]" style={{ background: b.color }} />
      <span className="flex-[2]" style={{ background: g.color }} />
    </div>
  )
}

/** A transit roundel from the network's own colors (route ring + bar). */
function Roundel({ skin }: { skin: MetroSkin }) {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
      <circle cx="15" cy="15" r="10.5" fill={skin.paper} stroke={skin.ring} strokeWidth="4" />
      <rect x="1" y="12" width="28" height="6" rx="1.5" fill={skin.bar} />
    </svg>
  )
}

function MetroFooter({
  skin,
  feedback,
  canCheck,
  onCheck,
  onReset,
}: {
  skin: MetroSkin
  feedback: Feedback
  canCheck: boolean
  onCheck: () => void
  onReset: () => void
}) {
  if (feedback === "correct") {
    return (
      <div className="flex flex-col gap-2">
        <Chip tone="ok">Routed. C and D are now in service.</Chip>
        <MetroBtn skin={skin} tone="secondary" onClick={onReset}>
          Plan again
        </MetroBtn>
      </div>
    )
  }
  if (feedback === "fail") {
    return (
      <div className="flex flex-col gap-2">
        <Chip tone="bad">That pair isn&rsquo;t in the plan. Re-check the route list.</Chip>
        <MetroBtn skin={skin} onClick={onReset}>
          Try again
        </MetroBtn>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center text-[13px]" style={{ color: skin.sub }}>
        Compare the plan to the map, then drag between the two stops.
      </p>
      <MetroBtn skin={skin} disabled={!canCheck} onClick={onCheck}>
        Check the plan
      </MetroBtn>
    </div>
  )
}

/** An ink, sign-style action button (the metro register, not the lilac CTA). */
function MetroBtn({
  skin,
  children,
  onClick,
  disabled,
  tone = "primary",
}: {
  skin: MetroSkin
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  tone?: "primary" | "secondary"
}) {
  const style: CSSProperties =
    tone === "primary"
      ? { background: skin.btnBg, color: skin.btnInk }
      : { background: "transparent", color: skin.ink, border: `1px solid ${skin.btnBorder}` }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full rounded-full py-3.5 text-center text-[15px] font-bold outline-none transition-transform active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-lilac-strong/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-40"
      style={style}
    >
      {children}
    </button>
  )
}

function Chip({ tone, children }: { tone: "ok" | "bad"; children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 text-center">
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full text-white",
          tone === "ok" ? "bg-success" : "bg-danger",
        )}
        aria-hidden
      >
        {tone === "ok" ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <p role="status" className="text-sm font-medium text-foreground">
        {children}
      </p>
    </div>
  )
}

function Legend({ skin }: { skin: MetroSkin }) {
  return (
    <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {skin.tracks.map((t) => (
        <span
          key={t.id}
          className="flex items-center gap-1.5 text-[10px] font-bold"
          style={{ color: skin.sub }}
        >
          <span className="h-2 w-6 rounded-full" style={{ background: t.color }} />
          {t.name}
        </span>
      ))}
    </div>
  )
}
