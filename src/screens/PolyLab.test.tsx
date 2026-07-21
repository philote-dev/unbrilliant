import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const { loadCatalog, runRole } = vi.hoisted(() => ({
  loadCatalog: vi.fn(),
  runRole: vi.fn(),
}))

vi.mock("@/lib/navigation", () => ({ useNavigation: () => ({ back: vi.fn() }) }))
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }))
vi.mock("@/lib/ai/polyClient", () => ({
  loadPolyWorkbenchCatalog: loadCatalog,
  runPolyWorkbenchRole: runRole,
}))
vi.mock("@/lessons/stacksQueues/PolyCheckpoint", () => ({
  PolyCheckpoint: ({ voice }: { voice?: boolean }) => (
    <div>{voice ? "Voice checkpoint" : "Keyboard checkpoint"}</div>
  ),
}))
vi.mock("./polyLab/VoiceLab", () => ({
  VoiceLab: () => <section><h2>Voice Lab</h2></section>,
}))

import { PolyLab } from "./PolyLab"

const catalog = [
  {
    id: "openai-group/gpt-5.4-nano",
    label: "GPT-5.4 nano",
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 1.25,
    priceReference: "OpenAI list price",
  },
  {
    id: "aws-bedrock/qwen.qwen3-32b-v1-0",
    label: "Qwen3 32B",
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 0.78,
    priceReference: "AWS Bedrock US list price",
  },
  {
    id: "openai-group/gpt-5.4-mini",
    label: "GPT-5.4 mini",
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 4.5,
    priceReference: "OpenAI list price",
  },
]

describe("PolyLab workbench", () => {
  it("keeps model choices per text role and renders independent panels", async () => {
    loadCatalog.mockResolvedValue(catalog)
    render(<PolyLab />)

    await waitFor(() => expect(screen.getByLabelText("Hint model")).toBeEnabled())
    expect(screen.getByLabelText("Hint model")).toHaveValue(
      "aws-bedrock/qwen.qwen3-32b-v1-0",
    )
    expect(screen.getByLabelText("Score model")).toHaveValue("openai-group/gpt-5.4-mini")
    expect(screen.getByLabelText("Probe model")).toHaveValue("openai-group/gpt-5.4-mini")
    expect(screen.getByRole("heading", { name: "Voice Lab" })).toBeInTheDocument()

    await userEvent.selectOptions(
      screen.getByLabelText("Score model"),
      "aws-bedrock/qwen.qwen3-32b-v1-0",
    )

    expect(screen.getByLabelText("Hint model")).toHaveValue(
      "aws-bedrock/qwen.qwen3-32b-v1-0",
    )
    expect(screen.getByLabelText("Score model")).toHaveValue(
      "aws-bedrock/qwen.qwen3-32b-v1-0",
    )
    expect(screen.getByLabelText("Probe model")).toHaveValue("openai-group/gpt-5.4-mini")
    expect(screen.getByRole("heading", { name: "Hint" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Teach-back: keyboard" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Teach-back: voice" })).toBeInTheDocument()
  })

  it("runs a hint independently with the selected hint model", async () => {
    loadCatalog.mockResolvedValue(catalog)
    runRole.mockResolvedValue({
      role: "hint",
      model: catalog[1],
      output: { hint: "Which card can you reach next?" },
      durationMs: 42,
      requestCount: 1,
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      estimatedCostUsd: 0.000006,
    })
    render(<PolyLab />)

    await waitFor(() => expect(screen.getByLabelText("Hint model")).toBeEnabled())
    await userEvent.selectOptions(
      screen.getByLabelText("Hint model"),
      "aws-bedrock/qwen.qwen3-32b-v1-0",
    )
    await userEvent.click(screen.getByRole("button", { name: "Get a hint" }))

    await waitFor(() =>
      expect(runRole).toHaveBeenCalledWith(
        expect.objectContaining({
          role: "hint",
          model: "aws-bedrock/qwen.qwen3-32b-v1-0",
          scenarioId: "stacks",
        }),
      ),
    )
    expect(screen.getByText("Which card can you reach next?")).toBeInTheDocument()
    expect(screen.getByText("Exchange Inspector")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Teach-back: keyboard" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Teach-back: voice" })).toBeInTheDocument()
  })

  it("waits for an explicit action before opening the live microphone checkpoint", async () => {
    loadCatalog.mockResolvedValue(catalog)
    render(<PolyLab />)

    await waitFor(() => expect(screen.getByLabelText("Hint model")).toBeEnabled())
    expect(screen.getByText("Keyboard checkpoint")).toBeInTheDocument()
    expect(screen.queryByText("Voice checkpoint")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Start voice" }))
    expect(screen.getByText("Voice checkpoint")).toBeInTheDocument()
  })
})
