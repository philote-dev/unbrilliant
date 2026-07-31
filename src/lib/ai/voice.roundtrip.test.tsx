import { afterEach, describe, expect, it, vi } from "vitest"
import { base64ToBlob, blobToBase64, createRecorder } from "./voice"

afterEach(() => {
  vi.unstubAllGlobals()
})

// blobToBase64 relies on FileReader, which exists under jsdom (the "dom" test
// project) but not in the node project, so this round-trip lives in a .tsx file.
describe("blobToBase64", () => {
  it("round-trips base64 content (strips the data: prefix)", async () => {
    const original = "QUJD" // "ABC"
    const blob = base64ToBlob(original, "audio/webm")
    const out = await blobToBase64(blob)
    expect(out).toBe(original)
  })
})

function installRecorderBrowser() {
  const stopTrack = vi.fn()
  const stream = {
    getTracks: () => [{ stop: stopTrack }],
  } as unknown as MediaStream
  const getUserMedia = vi.fn().mockResolvedValue(stream)

  class FakeMediaRecorder {
    mimeType = "audio/webm;codecs=opus"
    ondataavailable: ((event: BlobEvent) => void) | null = null
    onstop: ((event: Event) => void) | null = null
    onerror: ((event: Event) => void) | null = null

    constructor(_stream: MediaStream) {}

    start() {}

    stop() {
      this.ondataavailable?.({
        data: new Blob(["recorded audio"], { type: this.mimeType }),
      } as BlobEvent)
      this.onstop?.(new Event("stop"))
    }
  }

  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } })
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder)
  return { getUserMedia, stopTrack }
}

describe("createRecorder", () => {
  it("records first and calls polyTranscribe-compatible input only after stop", async () => {
    const browser = installRecorderBrowser()
    const transcribe = vi.fn().mockResolvedValue({ text: "  spoken answer  " })
    const recorder = createRecorder(transcribe)

    await recorder.start()

    expect(browser.getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(transcribe).not.toHaveBeenCalled()

    await expect(recorder.stop()).resolves.toBe("  spoken answer  ")
    expect(transcribe).toHaveBeenCalledWith({
      audio: expect.any(String),
      mime: "audio/webm;codecs=opus",
    })
    expect(browser.stopTrack).toHaveBeenCalledTimes(1)
  })

  it("returns an empty transcript and releases the mic when transcription fails", async () => {
    const browser = installRecorderBrowser()
    const recorder = createRecorder(
      vi.fn().mockRejectedValue(new Error("polyTranscribe unavailable")),
    )

    await recorder.start()

    await expect(recorder.stop()).resolves.toBe("")
    expect(browser.stopTrack).toHaveBeenCalledTimes(1)
  })
})
