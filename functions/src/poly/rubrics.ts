import { Proposition, Rubric } from "./types"

const stacksRubric: Rubric = {
  conceptId: "stacks",
  propositions: [
    {
      id: "P1",
      text: "LIFO: the last item pushed is the first one removed",
      answerTokens: [
        "lifo",
        "last in first out",
        "last-in, first-out",
        "last in, first out",
        "last one in",
      ],
      probeFocus:
        "Ask whether the newest or oldest item leaves first. Do not ask which physical part is accessible.",
    },
    {
      id: "P2",
      text: "Only the top item is accessible",
      answerTokens: ["top"],
      probeFocus:
        "Ask which physical part of the stack is reachable. Do not ask which item leaves first or repeat the removal order.",
    },
  ],
}

const queuesRubric: Rubric = {
  conceptId: "queues",
  propositions: [
    {
      id: "P1",
      text: "FIFO: the first item added is the first one removed",
      answerTokens: [
        "fifo",
        "first in first out",
        "first-in, first-out",
        "first in, first out",
        "first one in",
      ],
      probeFocus:
        "Ask whether the earliest or latest arrival leaves first. Do not ask where items join or leave.",
    },
    {
      id: "P2",
      text: "You add at one end and remove from the other end",
      answerTokens: ["one end", "other end", "front", "back", "rear"],
      probeFocus:
        "Ask where a new item joins and where the next item leaves. Do not ask which arrival leaves first.",
    },
  ],
}

const arraysRubric: Rubric = {
  conceptId: "arrays",
  propositions: [
    {
      id: "P1",
      text: "A full fixed-size block has no spare room for another item",
      answerTokens: ["no spare room", "no room", "no free slot", "no space", "already full"],
      probeFocus:
        "Ask what problem appears when another item is added to a full block. Do not suggest a growth strategy.",
    },
    {
      id: "P2",
      text: "Growing by a fixed small amount forces a copy on almost every later append",
      answerTokens: [
        "copy every time",
        "copy each time",
        "copy again each time",
        "copy on every",
        "every append",
        "recopy",
        "over and over",
        "again and again",
      ],
      probeFocus:
        "Ask what work repeats after making room for only one more item. Do not suggest how much to grow.",
    },
    {
      id: "P3",
      text: "A proportionally bigger block makes copies rare",
      answerTokens: [
        "double",
        "twice as big",
        "twice the size",
        "proportional",
        "bigger block",
        "rare",
      ],
      probeFocus:
        "Ask how leaving substantial spare capacity changes future copying. Do not state a growth factor.",
    },
  ],
}

const linkedListsRubric: Rubric = {
  conceptId: "linked-lists",
  propositions: [
    {
      id: "P1",
      text: "Save the rest of the list (aim the new node at the tail) before repointing",
      answerTokens: [
        "save the rest",
        "save first",
        "new node first",
        "aim x",
        "new.next",
        "point the new node",
      ],
      probeFocus:
        "Ask what connection the new node must keep before the existing link changes. Do not state the pointer update.",
    },
    {
      id: "P2",
      text: "Repointing the predecessor first orphans the tail (unreachable from the head)",
      answerTokens: ["orphan", "orphaned", "unreachable", "floats off", "stranded", "lost the tail"],
      probeFocus:
        "Ask what happens to the remaining nodes after the predecessor points somewhere new. Do not name the failure or give the repair.",
    },
  ],
}

export const RUBRICS: Record<string, Rubric> = {
  stacks: stacksRubric,
  queues: queuesRubric,
  arrays: arraysRubric,
  "linked-lists": linkedListsRubric,
}

export function rubricFor(conceptId: string): Rubric | undefined {
  return RUBRICS[conceptId]
}

export function propositionsByIds(rubric: Rubric, ids: string[]): Proposition[] {
  return rubric.propositions.filter((p) => ids.includes(p.id))
}
