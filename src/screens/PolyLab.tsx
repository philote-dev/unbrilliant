import { useEffect, useMemo, useState } from "react"
import { ChevronLeft, CircleDollarSign, FlaskConical, Lightbulb, Mic, MessageSquareText } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PolyCheckpoint } from "@/lessons/stacksQueues/PolyCheckpoint"
import {
  loadPolyWorkbenchCatalog,
  runPolyWorkbenchRole,
  type HintResponse,
  type PolyWorkbenchModel,
  type PolyWorkbenchResult,
  type ScoreResponse,
  type ProbeResponse,
} from "@/lib/ai/polyClient"
import { useNavigation } from "@/lib/navigation"
import { ExchangeInspector } from "./polyLab/ExchangeInspector"
import { VoiceLab } from "./polyLab/VoiceLab"

type ScenarioId = "stacks" | "queues"
type RoleModels = { hint: string; score: string; probe: string }

interface Scenario {
  id: ScenarioId
  label: string
  goal: string[]
  learnerBuilt: string[]
  conceptId: "stacks" | "queues"
  conceptName: string
}

const SCENARIOS: readonly Scenario[] = [
  {
    id: "stacks",
    label: "Stacks",
    goal: ["A", "B", "C"],
    learnerBuilt: ["A", "B", "C"],
    conceptId: "stacks",
    conceptName: "stacks",
  },
  {
    id: "queues",
    label: "Queues",
    goal: ["A", "B", "C"],
    learnerBuilt: ["C", "B", "A"],
    conceptId: "queues",
    conceptName: "queues",
  },
]

const DEFAULT_HINT_MODEL = "aws-bedrock/qwen.qwen3-32b-v1-0"
const DEFAULT_SCORE_MODEL = "openai-group/gpt-5.4-mini"
const DEFAULT_PROBE_MODEL = "openai-group/gpt-5.4-mini"

function formatUsd(value: number | null): string {
  if (value === null) return "Unavailable"
  if (value < 0.01) return `$${value.toFixed(5)}`
  return `$${value.toFixed(3)}`
}

function RoleSelect({
  label,
  value,
  catalog,
  onChange,
}: {
  label: string
  value: string
  catalog: PolyWorkbenchModel[]
  onChange: (model: string) => void
}) {
  return (
    <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
      {label}
      <select
        aria-label={label}
        value={value}
        disabled={catalog.length === 0}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 rounded-xl border border-input bg-card px-3 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/70 disabled:opacity-50"
      >
        {catalog.map((model) => (
          <option key={model.id} value={model.id}>
            {model.label} (${model.inputUsdPerMillion}/M in, ${model.outputUsdPerMillion}/M out)
          </option>
        ))}
      </select>
    </label>
  )
}

function HintPanel({
  scenario,
  model,
  onResult,
}: {
  scenario: Scenario
  model: string
  onResult: (result: PolyWorkbenchResult) => void
}) {
  const [hints, setHints] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setHints([])
    setError(null)
  }, [scenario.id, model])

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await runPolyWorkbenchRole({
        role: "hint",
        model,
        scenarioId: scenario.id,
        input: hints.length === 0 ? {} : { priorHint: hints.at(-1) },
      })
      onResult(result)
      const hint = (result.output as HintResponse).hint
      if (hint) setHints((current) => [...current, hint])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Hint request failed.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-lilac-strong">
          <Lightbulb className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-foreground">Hint</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            A real wrong build from the selected lesson context. The model sees no correct order.
          </p>
        </div>
      </div>
      <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-3 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-faint">Learner built</p>
        <p className="mt-1 font-mono text-foreground">{scenario.learnerBuilt.join(" → ")}</p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-faint">Goal leaves as</p>
        <p className="mt-1 font-mono text-foreground">{scenario.goal.join(" → ")}</p>
      </div>
      {hints.map((hint, index) => (
        <p key={`${hint}-${index}`} className="mt-3 rounded-xl border border-lilac-strong/35 bg-lilac-soft/50 px-3 py-2 text-sm text-foreground">
          <span className="mr-2 text-xs font-semibold text-lilac-strong">
            {index === 0 ? "Poly" : "Another angle"}
          </span>
          {hint}
        </p>
      ))}
      {error && <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-foreground">{error}</p>}
      <Button
        className="mt-4"
        onClick={() => void run()}
        disabled={loading || hints.length >= 2}
      >
        {loading ? "Generating..." : hints.length === 0 ? "Get a hint" : "Try a different angle"}
      </Button>
    </section>
  )
}

function TeachbackPanel({
  scenario,
  mode,
  models,
  onResult,
}: {
  scenario: Scenario
  mode: "keyboard" | "voice"
  models: Pick<RoleModels, "score" | "probe">
  onResult: (result: PolyWorkbenchResult) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [runId, setRunId] = useState(0)
  const [done, setDone] = useState(false)
  const [voiceStarted, setVoiceStarted] = useState(mode === "keyboard")

  const scoreExplanation = async (input: { conceptId: string; explanation: string }) => {
    try {
      const result = await runPolyWorkbenchRole({
        role: "score",
        model: models.score,
        scenarioId: scenario.id,
        input: { explanation: input.explanation },
      })
      onResult(result)
      return result.output as ScoreResponse
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Score request failed.")
      throw cause
    }
  }

  const requestProbe = async (input: {
    conceptId: string
    propositionId: string
    explanation: string
  }) => {
    try {
      const result = await runPolyWorkbenchRole({
        role: "probe",
        model: models.probe,
        scenarioId: scenario.id,
        input: {
          propositionId: input.propositionId,
          explanation: input.explanation,
        },
      })
      onResult(result)
      return result.output as ProbeResponse
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Probe request failed.")
      throw cause
    }
  }

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-lilac-strong">
          {mode === "voice" ? <Mic className="size-5" /> : <MessageSquareText className="size-5" />}
        </span>
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Teach-back: {mode}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Score: {models.score}. Probe: {models.probe}.
          </p>
        </div>
      </div>
      {error && <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-foreground">{error}</p>}
      <div className="mt-4 min-h-[360px] rounded-2xl border border-border bg-background/45 p-4">
        {mode === "voice" && !voiceStarted ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Start a real voice turn to hear Poly&apos;s prompt and open your microphone.
            </p>
            <Button className="mt-4" onClick={() => setVoiceStarted(true)}>
              <Mic className="size-4" />
              Start voice
            </Button>
          </div>
        ) : done ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
            <p className="text-sm font-semibold text-foreground">Checkpoint complete.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => {
                setError(null)
                setDone(false)
                setRunId((current) => current + 1)
              }}
            >
              Run again
            </Button>
          </div>
        ) : (
          <PolyCheckpoint
            key={`${scenario.id}-${mode}-${models.score}-${models.probe}-${runId}`}
            conceptId={scenario.conceptId}
            conceptName={scenario.conceptName}
            uid={null}
            voice={mode === "voice"}
            scoreExplanation={scoreExplanation}
            requestProbe={requestProbe}
            saveExplanation={async () => {}}
            onDone={() => setDone(true)}
          />
        )}
      </div>
    </section>
  )
}

function CostLedger({ results }: { results: PolyWorkbenchResult[] }) {
  const groups = useMemo(() => {
    const grouped = new Map<string, { role: string; model: string; cost: number | null; tokens: number | null }>()
    for (const result of results) {
      const key = `${result.role}:${result.model.id}`
      const previous = grouped.get(key)
      grouped.set(key, {
        role: result.role,
        model: result.model.label,
        cost:
          previous?.cost === null || result.estimatedCostUsd === null
            ? null
            : (previous?.cost ?? 0) + result.estimatedCostUsd,
        tokens:
          previous?.tokens === null || result.usage.totalTokens === null
            ? null
            : (previous?.tokens ?? 0) + result.usage.totalTokens,
      })
    }
    return [...grouped.values()]
  }, [results])

  return (
    <aside className="rounded-3xl border border-border bg-card p-5 shadow-card xl:sticky xl:top-4">
      <div className="flex items-center gap-2">
        <CircleDollarSign className="size-4 text-lilac-strong" />
        <h2 className="font-semibold text-foreground">Alternative costs</h2>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Gateway tokens multiplied by public reference rates.
      </p>
      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-faint">Run any panel to add a session estimate.</p>
      ) : (
        <div className="mt-4 divide-y divide-border">
          {groups.map((group) => (
            <div key={`${group.role}-${group.model}`} className="py-3">
              <p className="text-sm font-semibold text-foreground">{group.model}</p>
              <p className="text-xs text-muted-foreground">{group.role} · {group.tokens ?? "?"} tokens</p>
              <p className="mt-1 text-sm font-semibold text-foreground">{formatUsd(group.cost)}</p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 rounded-2xl border border-warning/50 bg-warning-soft p-3 text-xs leading-relaxed text-warning-foreground">
        Estimate, not invoice. TrueFoundry routing, region, discounts, and company pricing can change billed cost.
      </p>
    </aside>
  )
}

export function PolyLab() {
  const { back } = useNavigation()
  const [catalog, setCatalog] = useState<PolyWorkbenchModel[]>([])
  const [scenarioId, setScenarioId] = useState<ScenarioId>("stacks")
  const [models, setModels] = useState<RoleModels>({
    hint: DEFAULT_HINT_MODEL,
    score: DEFAULT_SCORE_MODEL,
    probe: DEFAULT_PROBE_MODEL,
  })
  const [results, setResults] = useState<PolyWorkbenchResult[]>([])
  const [setupError, setSetupError] = useState<string | null>(null)
  const scenario = SCENARIOS.find((candidate) => candidate.id === scenarioId) ?? SCENARIOS[0]

  useEffect(() => {
    let current = true
    void loadPolyWorkbenchCatalog()
      .then((nextCatalog) => {
        if (!current) return
        setCatalog(nextCatalog)
        const fallback = nextCatalog[0]?.id
        if (!fallback) return
        setModels((currentModels) => ({
          hint: nextCatalog.some((model) => model.id === currentModels.hint) ? currentModels.hint : fallback,
          score: nextCatalog.some((model) => model.id === currentModels.score) ? currentModels.score : fallback,
          probe: nextCatalog.some((model) => model.id === currentModels.probe) ? currentModels.probe : fallback,
        }))
      })
      .catch((cause) => {
        if (current) setSetupError(cause instanceof Error ? cause.message : "Model catalog unavailable.")
      })
    return () => {
      current = false
    }
  }, [])

  const changeModel = (role: keyof RoleModels, model: string) => {
    setModels((current) => ({ ...current, [role]: model }))
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 pb-12 pt-6 lg:px-0">
      <header className="relative rounded-3xl border border-border bg-card p-6 shadow-card">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="absolute left-4 top-4 flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronLeft className="size-5" />
        </button>
        <div className="pl-11">
          <div className="flex items-center gap-2 text-lilac-strong">
            <FlaskConical className="size-5" />
            <span className="text-xs font-bold uppercase tracking-[0.16em]">Local experiment</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Poly AI</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Test each Poly capability independently with a persistent model arrangement.
          </p>
        </div>
      </header>

      <section className="rounded-3xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => setScenarioId(candidate.id)}
              className={
                candidate.id === scenario.id
                  ? "rounded-full bg-lilac-strong px-4 py-2 text-sm font-semibold text-white"
                  : "rounded-full border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {candidate.label}
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <RoleSelect label="Hint model" value={models.hint} catalog={catalog} onChange={(model) => changeModel("hint", model)} />
          <RoleSelect label="Score model" value={models.score} catalog={catalog} onChange={(model) => changeModel("score", model)} />
          <RoleSelect label="Probe model" value={models.probe} catalog={catalog} onChange={(model) => changeModel("probe", model)} />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Text-role selections remain independent from the verified voice candidates below.
        </p>
        {setupError && <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-foreground">{setupError}</p>}
      </section>

      <VoiceLab />

      <ExchangeInspector results={results} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <HintPanel scenario={scenario} model={models.hint} onResult={(result) => setResults((current) => [...current, result])} />
          </div>
          <TeachbackPanel
            key={`${scenario.id}-keyboard`}
            scenario={scenario}
            mode="keyboard"
            models={{ score: models.score, probe: models.probe }}
            onResult={(result) => setResults((current) => [...current, result])}
          />
          <TeachbackPanel
            key={`${scenario.id}-voice`}
            scenario={scenario}
            mode="voice"
            models={{ score: models.score, probe: models.probe }}
            onResult={(result) => setResults((current) => [...current, result])}
          />
        </div>
        <CostLedger results={results} />
      </div>
    </div>
  )
}
