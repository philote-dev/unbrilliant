import { useEffect, useState } from "react"
import { Braces, ChevronDown, Sparkles } from "lucide-react"

import type { PolyWorkbenchResult } from "@/lib/ai/polyClient"
import { cn } from "@/lib/utils"

function roleLabel(role: PolyWorkbenchResult["role"]): string {
  return role.charAt(0).toUpperCase() + role.slice(1)
}

function receiptSummary(result: PolyWorkbenchResult): string {
  const decomposition = result.diagnostics?.decomposition
  if (!decomposition) return result.role === "hint" ? "Safe hint" : "No decomposition"
  if (result.role === "probe") return `Probe ${decomposition.selectedProbeId ?? ""}`.trim()
  return decomposition.propositions
    .map((proposition) => `${proposition.id} ${proposition.verdict ?? "unknown"}`)
    .join(" · ")
}

function DiagnosticBlock({ title, value }: { title: string; value: string }) {
  return (
    <section>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-faint">{title}</h4>
      <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-3 font-mono text-xs leading-relaxed text-foreground">
        {value}
      </pre>
    </section>
  )
}

function Decomposition({ result }: { result: PolyWorkbenchResult }) {
  const decomposition = result.diagnostics?.decomposition
  if (!decomposition) return null
  return (
    <section>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-faint">
        Concept breakdown · {decomposition.conceptId}
      </h4>
      <div className="mt-2 grid gap-2">
        {decomposition.propositions.map((proposition) => (
          <div key={proposition.id} className="rounded-xl border border-border bg-background px-3 py-2">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-foreground">
                {proposition.id} · {proposition.text}
              </p>
              {proposition.verdict && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    proposition.verdict === "covered"
                      ? "bg-success-soft text-success-foreground"
                      : proposition.verdict === "partial"
                        ? "bg-warning-soft text-warning-foreground"
                        : "bg-danger-soft text-danger-foreground",
                  )}
                >
                  {proposition.verdict}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Probe guidance: {proposition.probeFocus}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function ExchangeInspector({ results }: { results: PolyWorkbenchResult[] }) {
  const [open, setOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)

  useEffect(() => {
    if (results.length === 0) return
    setOpen(true)
    setSelectedIndex(results.length - 1)
  }, [results.length])

  if (results.length === 0) return null
  const selected = results[selectedIndex] ?? results[results.length - 1]
  const attempts = selected.diagnostics?.attempts ?? []
  const sent = attempts
    .map(
      (attempt, index) =>
        `Attempt ${index + 1}\nSystem:\n${attempt.request.system}\n\nUser:\n${attempt.request.user}`,
    )
    .join("\n\n")
  const returned = attempts.map((attempt) => attempt.rawResponse).join("\n\n")

  return (
    <details
      className="rounded-3xl border border-border bg-card shadow-card"
      open={open}
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Braces className="size-4 text-lilac-strong" />
          Exchange Inspector
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {results.length}
          </span>
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div
        data-testid="exchange-inspector"
        className="grid max-h-[420px] overflow-y-auto border-t border-border bg-muted/25 lg:grid-cols-[220px_minmax(0,1fr)]"
      >
        <div className="border-b border-border p-3 lg:border-b-0 lg:border-r">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-faint">
            Local receipts
          </p>
          <div className="flex gap-1 overflow-x-auto lg:flex-col">
            {results.map((result, index) => {
              const active = result === selected
              return (
                <button
                  key={`${result.role}-${result.model.id}-${index}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedIndex(index)}
                  className={cn(
                    "min-w-44 rounded-xl px-3 py-2 text-left transition-colors lg:min-w-0",
                    active
                      ? "bg-lilac-soft text-lilac-foreground"
                      : "text-muted-foreground hover:bg-background hover:text-foreground",
                  )}
                >
                  <p className="text-sm font-semibold">
                    {roleLabel(result.role)} · {result.model.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed">{receiptSummary(result)}</p>
                </button>
              )
            })}
          </div>
        </div>
        <div className="min-w-0 space-y-5 p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Sparkles className="size-3 text-lilac-strong" />
              {selected.model.id}
            </span>
            <span>{Math.round(selected.durationMs)} ms</span>
            <span>{selected.usage.totalTokens ?? "?"} tokens</span>
          </div>
          <Decomposition result={selected} />
          {attempts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-background px-3 py-2 text-sm text-muted-foreground">
              No local trace available for this exchange.
            </p>
          ) : (
            <>
              <DiagnosticBlock title="What Poly sent" value={sent} />
              <DiagnosticBlock title="What the model returned" value={returned} />
              <DiagnosticBlock title="What Poly used" value={JSON.stringify(selected.output, null, 2)} />
            </>
          )}
        </div>
      </div>
    </details>
  )
}
