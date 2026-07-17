import type { EvalFixture } from "./types"

export const EVAL_FIXTURES: EvalFixture[] = [
  {
    id: "hint-stack-order",
    feature: "hint",
    input: {
      stageId: "stacks-and-queues",
      skill: "stackConstruct",
      discipline: "stack",
      learnerOrder: ["A", "B", "C"],
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "hint-array-grow",
    feature: "hint",
    input: {
      stageId: "arrays",
      skill: "grow",
      discipline: "array",
      learnerOrder: ["grow the block by one slot"],
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "score-stack-covered",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation:
        "You can only reach the top card. New cards go on top, so the newest card is removed first.",
    },
    expected: { P1: "covered", P2: "covered", P3: "covered" },
  },
  {
    id: "score-queue-covered",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation:
        "Items join at the back and leave from the front, so they leave in the same order they arrived.",
    },
    expected: { P1: "covered", P2: "covered", P3: "covered" },
  },
  {
    id: "score-array-gap",
    feature: "score",
    input: {
      conceptId: "arrays",
      explanation: "The block is full, so adding one item needs more space.",
    },
    expected: { P1: "covered", P2: "missing", P3: "missing" },
  },
  {
    id: "probe-stack-p1",
    feature: "probe",
    input: {
      conceptId: "stacks",
      propositionId: "P1",
      explanation: "I know I can only touch the top card.",
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
]
