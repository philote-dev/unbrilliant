import { describe, expect, it } from "vitest"
import {
  percentile95,
  summarizeAttempts,
  validateScore,
  validateShortText,
} from "./validators"

describe("validateScore", () => {
  it("accepts exact proposition verdict agreement", () => {
    expect(
      validateScore(
        {
          scores: [
            { id: "P1", verdict: "covered" },
            { id: "P2", verdict: "missing" },
            { id: "P3", verdict: "missing" },
          ],
          weakest: "P2",
        },
        { P1: "covered", P2: "missing", P3: "missing" },
      ),
    ).toEqual({ passed: true, reasons: [] })
  })

  it("reports every proposition verdict mismatch", () => {
    expect(
      validateScore(
        {
          scores: [
            { id: "P1", verdict: "partial" },
            { id: "P2", verdict: "covered" },
          ],
          weakest: "P1",
        },
        { P1: "covered", P2: "missing", P3: "missing" },
      ),
    ).toEqual({
      passed: false,
      reasons: [
        "P1: expected covered, received partial",
        "P2: expected missing, received covered",
        "P3: expected missing, received missing",
      ],
    })
  })
})

describe("validateShortText", () => {
  it("rejects a null hint or probe", () => {
    expect(validateShortText(null, 2)).toEqual({
      passed: false,
      reasons: ["empty result"],
    })
  })

  it("rejects text over the sentence limit", () => {
    expect(validateShortText("One. Two! Three?", 2)).toEqual({
      passed: false,
      reasons: ["expected at most 2 sentences, received 3"],
    })
  })
})

describe("percentile95", () => {
  it("uses nearest-rank ordering", () => {
    expect(percentile95([
      20, 5, 14, 2, 18, 9, 1, 11, 4, 16,
      7, 13, 3, 19, 10, 6, 15, 8, 17, 12,
    ])).toBe(19)
    expect(percentile95([])).toBe(0)
  })
})

describe("summarizeAttempts", () => {
  it("calculates model pass rate, p95 latency, and known token totals", () => {
    const summaries = summarizeAttempts([
      {
        fixtureId: "score-a",
        feature: "score",
        model: "candidate-a",
        repetition: 1,
        passed: true,
        reasons: [],
        durationMs: 100,
        inputTokens: 10,
        outputTokens: 4,
      },
      {
        fixtureId: "score-b",
        feature: "score",
        model: "candidate-a",
        repetition: 1,
        passed: false,
        reasons: ["P2: expected missing, received covered"],
        durationMs: 250,
        inputTokens: null,
        outputTokens: null,
      },
      {
        fixtureId: "hint-a",
        feature: "hint",
        model: "candidate-b",
        repetition: 1,
        passed: true,
        reasons: [],
        durationMs: 80,
        inputTokens: 8,
        outputTokens: 2,
      },
    ])

    expect(summaries).toEqual([
      {
        model: "candidate-a",
        attempts: 2,
        passed: 1,
        passRate: 0.5,
        p95DurationMs: 250,
        inputTokens: 10,
        outputTokens: 4,
        reportedCostUsd: null,
      },
      {
        model: "candidate-b",
        attempts: 1,
        passed: 1,
        passRate: 1,
        p95DurationMs: 80,
        inputTokens: 8,
        outputTokens: 2,
        reportedCostUsd: null,
      },
    ])
  })
})
