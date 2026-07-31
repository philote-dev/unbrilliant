import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import type { PolyWorkbenchResult } from "@/lib/ai/polyClient"
import { ExchangeInspector } from "./ExchangeInspector"

const scoreResult: PolyWorkbenchResult = {
  role: "score",
  model: {
    id: "openai-group/gpt-5.4-mini",
    label: "GPT-5.4 mini",
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 4.5,
    priceReference: "OpenAI list price",
  },
  output: {
    scores: [
      { id: "P1", verdict: "covered" },
      { id: "P2", verdict: "missing" },
    ],
    weakest: "P2",
  },
  durationMs: 820,
  requestCount: 1,
  usage: { inputTokens: 210, outputTokens: 30, totalTokens: 240 },
  estimatedCostUsd: 0.0002925,
  diagnostics: {
    attempts: [
      {
        request: {
          system: "Score each proposition independently.",
          user: "Learner explanation: A stack is first in, last out.",
          model: "openai-group/gpt-5.4-mini",
          temperature: 0,
        },
        rawResponse:
          '{"scores":[{"id":"P1","verdict":"covered"},{"id":"P2","verdict":"missing"}],"weakest":"P2"}',
      },
    ],
    decomposition: {
      conceptId: "stacks",
      selectedProbeId: "P2",
      propositions: [
        {
          id: "P1",
          text: "The last item pushed is the first one removed.",
          verdict: "covered",
          probeFocus: "Ask whether the newest or oldest item leaves first.",
        },
        {
          id: "P2",
          text: "Only the top item is accessible.",
          verdict: "missing",
          probeFocus: "Ask which physical part of the stack is reachable.",
        },
      ],
    },
  },
}

const hintResult: PolyWorkbenchResult = {
  ...scoreResult,
  role: "hint",
  model: {
    ...scoreResult.model,
    id: "aws-bedrock/qwen.qwen3-32b-v1-0",
    label: "Qwen3 32B",
  },
  output: { hint: "Which card can you reach next?" },
  diagnostics: {
    attempts: [
      {
        request: {
          system: "Write one short tutoring hint.",
          user: "Learner built: A, B, C.",
          model: "aws-bedrock/qwen.qwen3-32b-v1-0",
        },
        rawResponse: "Which card can you reach next?",
      },
    ],
    decomposition: null,
  },
}

describe("ExchangeInspector", () => {
  it("shows a scrollable score receipt with decomposition and full exchange text", () => {
    render(<ExchangeInspector results={[scoreResult]} />)

    expect(screen.getByText("Exchange Inspector")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Score · GPT-5\.4 mini/ })).toBeInTheDocument()
    expect(screen.getByText(/Only the top item is accessible/)).toBeInTheDocument()
    expect(screen.getByText(/Probe guidance: Ask which physical part/)).toBeInTheDocument()
    expect(screen.getByText("What Poly sent")).toBeInTheDocument()
    expect(screen.getByText("What the model returned")).toBeInTheDocument()
    expect(screen.getByText("What Poly used")).toBeInTheDocument()
    expect(screen.getByText(/Score each proposition independently/)).toBeInTheDocument()
    expect(screen.getByTestId("exchange-inspector")).toHaveClass("max-h-[420px]", "overflow-y-auto")
  })

  it("switches detail to the selected receipt", async () => {
    render(<ExchangeInspector results={[scoreResult, hintResult]} />)

    await userEvent.click(screen.getByRole("button", { name: /Hint · Qwen3 32B/ }))

    expect(screen.getByText("Which card can you reach next?")).toBeInTheDocument()
    expect(screen.queryByText("P2 missing")).not.toBeInTheDocument()
  })
})
