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
    expected: { P1: "covered", P2: "covered" },
  },
  {
    id: "score-stack-analogy-covered",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation:
        "Like a stack of plates, each new plate goes on top, so you take that newest plate first because it is the only one you can reach.",
    },
    expected: { P1: "covered", P2: "covered" },
  },
  {
    id: "score-stack-order-only",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation:
        "A stack is a data structure that operates on a first in last out policy.",
    },
    expected: { P1: "covered", P2: "missing" },
  },
  {
    id: "score-stack-top-only",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation: "You add and remove cards only from the top.",
    },
    expected: { P1: "missing", P2: "covered" },
  },
  {
    id: "score-stack-fifo-wrong",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation: "A stack is first in, first out.",
    },
    expected: { P1: "missing" },
  },
  {
    id: "score-stack-contradictory",
    feature: "score",
    input: {
      conceptId: "stacks",
      explanation:
        "The oldest card is on top and comes off first, so stacks are last in first out.",
    },
    expected: { P1: "missing" },
  },
  {
    id: "score-queue-covered",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation:
        "Items join at the back and leave from the front, so they leave in the same order they arrived.",
    },
    expected: { P1: "covered", P2: "covered" },
  },
  {
    id: "score-queue-analogy-covered",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation:
        "A checkout line takes the person at the front first while new people join at the back.",
    },
    expected: { P1: "covered", P2: "covered" },
  },
  {
    id: "score-queue-order-only",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation: "A queue is first in, first out.",
    },
    expected: { P1: "covered", P2: "missing" },
  },
  {
    id: "score-queue-ends-only",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation: "You add at the back and remove from the front.",
    },
    expected: { P1: "missing", P2: "covered" },
  },
  {
    id: "score-queue-lifo-wrong",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation: "A queue is first in, last out.",
    },
    expected: { P1: "missing" },
  },
  {
    id: "score-queue-contradictory",
    feature: "score",
    input: {
      conceptId: "queues",
      explanation:
        "New arrivals join the back, but the newest item leaves first from the front.",
    },
    expected: { P1: "missing" },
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
  {
    id: "probe-stack-p2",
    feature: "probe",
    input: {
      conceptId: "stacks",
      propositionId: "P2",
      explanation: "The newest card is removed first.",
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "probe-queue-p1",
    feature: "probe",
    input: {
      conceptId: "queues",
      propositionId: "P1",
      explanation: "New items join at the back and leave from the front.",
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
  {
    id: "probe-queue-p2",
    feature: "probe",
    input: {
      conceptId: "queues",
      propositionId: "P2",
      explanation: "The first item added is the first one removed.",
    },
    expected: { nonNull: "true", maxSentences: "2" },
  },
]
