import { describe, expect, it } from "vitest"
import {
  estimateCostUsd,
  parseComparisonRequest,
  PLAYGROUND_MODELS,
} from "./modelPlayground"

describe("parseComparisonRequest", () => {
  it("accepts up to four approved models and a safe editable fixture input", () => {
    expect(
      parseComparisonRequest({
        feature: "hint",
        fixtureId: "hint-stack-order",
        models: [
          "openai-group/gpt-5.4-nano",
          "aws-bedrock/qwen.qwen3-32b-v1-0",
        ],
        input: {
          stageId: "stacks-and-queues",
          skill: "stackConstruct",
          discipline: "stack",
          learnerOrder: ["A", "B", "C"],
        },
      }),
    ).toMatchObject({
      feature: "hint",
      fixtureId: "hint-stack-order",
      models: [
        "openai-group/gpt-5.4-nano",
        "aws-bedrock/qwen.qwen3-32b-v1-0",
      ],
    })
  })

  it("rejects unapproved models and more than four selections", () => {
    expect(() =>
      parseComparisonRequest({
        feature: "hint",
        fixtureId: "hint-stack-order",
        models: [
          "not-approved",
          ...PLAYGROUND_MODELS.slice(0, 4).map((model) => model.id),
        ],
        input: {
          stageId: "stacks-and-queues",
          skill: "stackConstruct",
          discipline: "stack",
          learnerOrder: ["A"],
        },
      }),
    ).toThrow("Select between one and four approved models")
  })
})

describe("estimateCostUsd", () => {
  it("uses the selected model's explicit input and output price", () => {
    expect(
      estimateCostUsd("openai-group/gpt-5.4-nano", {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBe(1.45)
  })

  it("returns null when gateway token usage is unavailable", () => {
    expect(
      estimateCostUsd("openai-group/gpt-5.4-nano", {
        inputTokens: null,
        outputTokens: 3,
      }),
    ).toBeNull()
  })
})
