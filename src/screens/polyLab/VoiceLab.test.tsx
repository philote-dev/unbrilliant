import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import type { RealtimeTranscriber } from "@/lib/ai/realtimeTranscriber"
import type { VoiceRecorder } from "@/lib/ai/voice"
import { VoiceLab } from "./VoiceLab"

const catalog = [
  {
    modelId: "gateway/tts",
    capability: "tts" as const,
    audio: { outputMimeTypes: ["audio/mpeg"] },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "verified" as const,
    productionDefault: false,
  },
  {
    modelId: "gateway/stt-default",
    capability: "batch_stt" as const,
    audio: { inputMimeTypes: ["audio/webm"] },
    referencePrice: { amountUsd: 0.006, unit: "audio minute" },
    verification: "verified" as const,
    productionDefault: true,
  },
  {
    modelId: "gateway/stt-experiment",
    capability: "batch_stt" as const,
    audio: { inputMimeTypes: ["audio/webm"] },
    referencePrice: { amountUsd: null, unit: "audio minute" },
    verification: "verified" as const,
    productionDefault: false,
  },
  {
    modelId: "gateway/realtime-pending",
    capability: "realtime" as const,
    audio: { encoding: "pcm16" as const, sampleRateHz: 24_000 },
    referencePrice: { amountUsd: null, unit: "audio minute" },
    verification: "pending" as const,
    productionDefault: false,
  },
  {
    modelId: "gateway/pending",
    capability: "tts" as const,
    audio: { outputMimeTypes: ["audio/mpeg"] },
    referencePrice: { amountUsd: null, unit: "audio character" },
    verification: "pending" as const,
    productionDefault: false,
  },
]

function baseDeps() {
  return {
    loadCatalog: vi.fn().mockResolvedValue({
      candidates: catalog,
      productionDefaults: {
        tts: null,
        batch_stt: "gateway/stt-default",
        realtime: null,
      },
    }),
    speak: vi.fn().mockResolvedValue({
      audio: "QUJD",
      mime: "audio/mpeg",
    }),
    play: vi.fn().mockResolvedValue(undefined),
    createBatchRecorder: vi.fn(
      () =>
        ({
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn().mockResolvedValue("batch transcript"),
          cancel: vi.fn(),
        }) satisfies VoiceRecorder,
    ),
    createLiveTranscriber: vi.fn(
      () =>
        ({
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn(),
        }) satisfies RealtimeTranscriber,
    ),
    now: vi
      .fn()
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(1_042)
      .mockReturnValue(2_000),
  }
}

describe("VoiceLab", () => {
  it("keeps pending Realtime unavailable and verified capability selections isolated", async () => {
    const deps = baseDeps()
    render(<VoiceLab {...deps} />)

    await waitFor(() =>
      expect(screen.getByLabelText("TTS voice model")).toBeEnabled(),
    )
    expect(screen.queryByRole("option", { name: /gateway\/pending/ })).toBeNull()
    expect(screen.getByLabelText("TTS voice model")).toHaveValue("gateway/tts")
    expect(screen.getByLabelText("Batch STT voice model")).toHaveValue(
      "gateway/stt-default",
    )
    expect(screen.getByLabelText("Realtime voice model")).toBeDisabled()
    expect(screen.getByLabelText("Realtime voice model")).toHaveValue("")
    expect(screen.queryByRole("option", { name: /gateway\/realtime-pending/ })).toBeNull()
    expect(screen.getByText("Pending gateway verification.")).toBeInTheDocument()
    expect(screen.getByText("No verified Realtime candidate.")).toBeInTheDocument()
    expect(
      screen.getByText("Production default: gateway/stt-default"),
    ).toBeInTheDocument()
    expect(screen.getAllByText("Production default: Not configured")).toHaveLength(2)
    expect(
      screen.getByRole("option", { name: "gateway/tts" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("option", {
        name: "gateway/stt-default",
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/\$0\.006 \/ audio minute/)).toBeNull()

    await userEvent.selectOptions(
      screen.getByLabelText("Batch STT voice model"),
      "gateway/stt-experiment",
    )

    expect(screen.getByLabelText("Batch STT voice model")).toHaveValue(
      "gateway/stt-experiment",
    )
    expect(screen.getByLabelText("TTS voice model")).toHaveValue("gateway/tts")
    expect(screen.getByLabelText("Realtime voice model")).toHaveValue("")
  })

  it("plays TTS and records a safe success receipt before promotion", async () => {
    const deps = baseDeps()
    render(<VoiceLab {...deps} />)
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Play TTS sample" })).toBeEnabled(),
    )

    await userEvent.clear(screen.getByLabelText("TTS sample text"))
    await userEvent.type(
      screen.getByLabelText("TTS sample text"),
      "A short test line.",
    )
    await userEvent.click(screen.getByRole("button", { name: "Play TTS sample" }))

    await waitFor(() =>
      expect(screen.getByText("Playable audio · audio/mpeg")).toBeInTheDocument(),
    )
    expect(deps.speak).toHaveBeenCalledWith({
      text: "A short test line.",
      model: "gateway/tts",
    })
    expect(deps.play).toHaveBeenCalledTimes(1)
    expect(screen.getByText("42 ms")).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: /promote gateway\/tts/i }),
    )
    expect(
      screen.getByText("Preferred in this lab: gateway/tts"),
    ).toBeInTheDocument()
  })

  it("records a batch transcript while Realtime remains unavailable", async () => {
    const deps = baseDeps()
    render(<VoiceLab {...deps} />)
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Start batch recording" }),
      ).toBeEnabled(),
    )

    await userEvent.click(
      screen.getByRole("button", { name: "Start batch recording" }),
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Finish batch recording" }),
    )
    await waitFor(() =>
      expect(screen.getByText("batch transcript")).toBeInTheDocument(),
    )

    expect(screen.getByRole("button", { name: "Realtime unavailable" })).toBeDisabled()
    expect(deps.createLiveTranscriber).not.toHaveBeenCalled()
    expect(screen.getAllByText("Success")).toHaveLength(1)
  })

  it("disables unavailable capabilities and never renders raw error details", async () => {
    const deps = baseDeps()
    deps.loadCatalog.mockResolvedValue({
      candidates: [
        {
          ...catalog[0],
          verification: "verified",
        },
      ],
      productionDefaults: {
        tts: null,
        batch_stt: "gateway/stt-default",
        realtime: null,
      },
    })
    deps.speak.mockRejectedValue(
      new Error("provider key secret-value was rejected"),
    )
    render(<VoiceLab {...deps} />)
    await waitFor(() =>
      expect(screen.getByLabelText("TTS voice model")).toBeEnabled(),
    )

    expect(screen.getByLabelText("Batch STT voice model")).toBeDisabled()
    expect(screen.getByLabelText("Realtime voice model")).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Play TTS sample" }))

    await waitFor(() =>
      expect(screen.getByText("Voice request failed.")).toBeInTheDocument(),
    )
    expect(screen.queryByText(/secret-value/i)).toBeNull()
  })
})
