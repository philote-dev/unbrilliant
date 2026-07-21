import { describe, it, expect, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PolyCheckpoint } from "./PolyCheckpoint"

function deps(over: Partial<Parameters<typeof PolyCheckpoint>[0]> = {}) {
  return {
    conceptId: "stacks",
    conceptName: "stacks",
    uid: null,
    onDone: vi.fn(),
    scoreExplanation: vi.fn().mockResolvedValue({
      scores: [
        { id: "P1", verdict: "covered" },
        { id: "P2", verdict: "covered" },
      ],
      weakest: null,
    }),
    requestProbe: vi.fn().mockResolvedValue({ question: "probe?" }),
    saveExplanation: vi.fn().mockResolvedValue(undefined),
    ...over,
  }
}

describe("PolyCheckpoint (keyboard mode)", () => {
  it("affirms and continues when the explanation covers everything", async () => {
    const props = deps()
    render(<PolyCheckpoint {...props} />)
    expect(screen.getByRole("textbox", { name: /your explanation/i })).toBeInTheDocument()
    await userEvent.type(screen.getByRole("textbox"), "last in first out")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    await userEvent.click(screen.getByRole("button", { name: /continue/i }))
    expect(props.onDone).toHaveBeenCalledTimes(1)
  })

  it("scores an obvious core explanation before accepting it", async () => {
    const props = deps()
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(
      screen.getByRole("textbox", { name: /your explanation/i }),
      "The newest card is on top, so it is the first card you can take off.",
    )
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    expect(props.scoreExplanation).toHaveBeenCalledWith({
      conceptId: "stacks",
      explanation: "The newest card is on top, so it is the first card you can take off.",
    })
    expect(props.requestProbe).not.toHaveBeenCalled()
  })

  it("probes the missing access mechanism for an order-only explanation", async () => {
    const props = deps({
      scoreExplanation: vi.fn().mockResolvedValue({
        scores: [
          { id: "P1", verdict: "covered" },
          { id: "P2", verdict: "missing" },
        ],
        weakest: "P2",
      }),
    })
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(
      screen.getByRole("textbox", { name: /your explanation/i }),
      "A stack is first in, last out.",
    )
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))

    await waitFor(() => expect(screen.getByText("probe?")).toBeInTheDocument())
    expect(props.requestProbe).toHaveBeenCalledWith({
      conceptId: "stacks",
      propositionId: "P2",
      explanation: "A stack is first in, last out.",
    })
  })

  it("combines complementary answers instead of counting one fact twice", async () => {
    const scoreExplanation = vi
      .fn()
      .mockResolvedValueOnce({
        scores: [
          { id: "P1", verdict: "missing" },
          { id: "P2", verdict: "covered" },
        ],
        weakest: "P1",
      })
      .mockResolvedValueOnce({
        scores: [
          { id: "P1", verdict: "covered" },
          { id: "P2", verdict: "missing" },
        ],
        weakest: "P2",
      })
    const props = deps({ scoreExplanation })
    render(<PolyCheckpoint {...props} />)

    await userEvent.type(screen.getByRole("textbox"), "I add and remove only at the top.")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() => expect(screen.getByText("probe?")).toBeInTheDocument())
    await userEvent.type(screen.getByRole("textbox"), "The newest item leaves first.")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    expect(props.requestProbe).toHaveBeenCalledTimes(1)
  })

  it("probes the weakest gap, then continues after the cap", async () => {
    const props = deps({
      maxExchanges: 2,
      scoreExplanation: vi.fn().mockResolvedValue({
        scores: [{ id: "P1", verdict: "missing" }],
        weakest: "P1",
      }),
    })
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(screen.getByRole("textbox"), "first answer")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() => expect(screen.getByText("probe?")).toBeInTheDocument())
    await userEvent.type(screen.getByRole("textbox"), "second answer")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    expect(props.requestProbe).toHaveBeenCalledTimes(1)
  })

  it("asks at most one follow-up by default", async () => {
    const props = deps({
      scoreExplanation: vi.fn().mockResolvedValue({
        scores: [{ id: "P1", verdict: "missing" }],
        weakest: "P1",
      }),
    })
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(screen.getByRole("textbox", { name: /your explanation/i }), "first answer")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() => expect(screen.getByText("probe?")).toBeInTheDocument())
    await userEvent.type(screen.getByRole("textbox", { name: /your explanation/i }), "second answer")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    expect(props.requestProbe).toHaveBeenCalledTimes(1)
  })

  it("stores the raw explanation when a uid is present", async () => {
    const props = deps({ uid: "alice" })
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(screen.getByRole("textbox"), "my explanation")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() =>
      expect(props.saveExplanation).toHaveBeenCalledWith("alice", {
        conceptId: "stacks",
        explanation: "my explanation",
      }),
    )
  })

  it("skips to continue when scoring fails", async () => {
    const props = deps({ scoreExplanation: vi.fn().mockRejectedValue(new Error("down")) })
    render(<PolyCheckpoint {...props} />)
    await userEvent.type(screen.getByRole("textbox"), "x")
    await userEvent.click(screen.getByRole("button", { name: /submit/i }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
  })
})

describe("PolyCheckpoint (voice mode)", () => {
  it("speaks the question, then starts one batch recording", async () => {
    const speakText = vi.fn().mockResolvedValue(undefined)
    const recorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(""),
      cancel: vi.fn(),
    }
    const createBatchRecorder = vi.fn(() => recorder)
    render(
      <PolyCheckpoint {...deps({ voice: true, speakText, createBatchRecorder })} />,
    )
    await waitFor(() =>
      expect(speakText).toHaveBeenCalledWith(
        "In your own words, explain stacks.",
        expect.any(AbortSignal),
      ),
    )
    await waitFor(() => expect(recorder.start).toHaveBeenCalledTimes(1))
    expect(createBatchRecorder).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Recording...")).toBeInTheDocument()
  })

  it("cancels Poly's in-flight speech when the checkpoint unmounts", async () => {
    // The bug: a checkpoint's TTS could resolve/play after navigation (e.g. landing
    // on the completion screen), so Poly "talked" from the previous segment. The
    // checkpoint must abort the speech turn on unmount.
    let captured: AbortSignal | undefined
    const speakText = vi.fn((_text: string, signal?: AbortSignal) => {
      captured = signal
      // Never resolves: simulates a fetch/playback still in flight at unmount.
      return new Promise<void>(() => {})
    })
    const { unmount } = render(
      <PolyCheckpoint
        {...deps({ voice: true, speakText })}
      />,
    )
    await waitFor(() => expect(speakText).toHaveBeenCalled())
    expect(captured?.aborted).toBe(false)
    unmount()
    expect(captured?.aborted).toBe(true)
  })

  it("shows no interim text, transcribes on stop, then scores the batch transcript", async () => {
    let resolveTranscript!: (value: string) => void
    const recorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(
        () => new Promise<string>((resolve) => {
          resolveTranscript = resolve
        }),
      ),
      cancel: vi.fn(),
    }
    const props = deps({
      voice: true,
      speakText: vi.fn().mockResolvedValue(undefined),
      createBatchRecorder: () => recorder,
    })
    render(<PolyCheckpoint {...props} />)
    await waitFor(() => expect(recorder.start).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(/last in first out/i)).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: /finish recording/i }),
    )
    expect(recorder.stop).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Transcribing your recording...")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /transcribing/i })).toBeDisabled()
    expect(props.scoreExplanation).not.toHaveBeenCalled()

    resolveTranscript("last in first out only the top")
    await waitFor(() =>
      expect(screen.getByText("last in first out only the top")).toBeInTheDocument(),
    )
    await userEvent.click(screen.getByRole("button", { name: /^done$/i }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument(),
    )
    expect(props.scoreExplanation).toHaveBeenCalledWith({
      conceptId: "stacks",
      explanation: "last in first out only the top",
    })
  })

  it("falls back to keyboard input and Continue when recording fails", async () => {
    const recorder = {
      start: vi.fn().mockRejectedValue(new Error("recorder unavailable")),
      stop: vi.fn().mockResolvedValue(""),
      cancel: vi.fn(),
    }
    const props = deps({
      voice: true,
      speakText: vi.fn().mockResolvedValue(undefined),
      createBatchRecorder: () => recorder,
    })
    render(<PolyCheckpoint {...props} />)

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /your explanation/i })).toBeInTheDocument(),
    )
    expect(screen.getByRole("button", { name: /continue without voice/i })).toBeInTheDocument()
    expect(props.scoreExplanation).not.toHaveBeenCalled()
  })

  it("falls back to keyboard input and Continue when transcription rejects", async () => {
    const recorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockRejectedValue(new Error("transcription unavailable")),
      cancel: vi.fn(),
    }
    const props = deps({
      voice: true,
      speakText: vi.fn().mockResolvedValue(undefined),
      createBatchRecorder: () => recorder,
    })
    render(<PolyCheckpoint {...props} />)

    await waitFor(() => expect(recorder.start).toHaveBeenCalledTimes(1))
    await userEvent.click(
      screen.getByRole("button", { name: /finish recording/i }),
    )
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /your explanation/i })).toBeInTheDocument(),
    )
    expect(
      screen.getByRole("button", { name: /continue without voice/i }),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: /continue without voice/i }),
    )
    expect(props.onDone).toHaveBeenCalledTimes(1)
    expect(props.scoreExplanation).not.toHaveBeenCalled()
  })

  it("never submits an empty batch transcript", async () => {
    const recorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue("   "),
      cancel: vi.fn(),
    }
    const props = deps({
      voice: true,
      speakText: vi.fn().mockResolvedValue(undefined),
      createBatchRecorder: () => recorder,
    })
    render(
      <PolyCheckpoint {...props} />,
    )
    await waitFor(() => expect(recorder.start).toHaveBeenCalledTimes(1))
    await userEvent.click(screen.getByRole("button", { name: /finish recording/i }))
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /your explanation/i })).toBeInTheDocument(),
    )
    expect(props.scoreExplanation).not.toHaveBeenCalled()
  })

  it("switches to the keyboard via the grabber and submits typed text", async () => {
    const recorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(""),
      cancel: vi.fn(),
    }
    const props = deps({
      voice: true,
      speakText: vi.fn().mockResolvedValue(undefined),
      createBatchRecorder: () => recorder,
    })
    render(<PolyCheckpoint {...props} />)
    await waitFor(() => expect(recorder.start).toHaveBeenCalled())
    await userEvent.click(screen.getByRole("button", { name: /type instead/i }))
    expect(recorder.cancel).toHaveBeenCalled()
    const box = await screen.findByRole("textbox", { name: /your explanation/i })
    await userEvent.type(box, "typed answer")
    await userEvent.click(screen.getByRole("button", { name: /^submit$/i }))
    await waitFor(() =>
      expect(props.scoreExplanation).toHaveBeenCalledWith({
        conceptId: "stacks",
        explanation: "typed answer",
      }),
    )
  })
})
