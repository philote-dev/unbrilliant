export interface Proposition {
  id: string
  text: string
  // Phrases that count as giving the proposition away if they appear in AI
  // output before the learner has demonstrated it. Case-insensitive substring
  // match (see verifier). Authored per proposition, including the abstract ones.
  answerTokens: string[]
  // Author-owned intent for a follow-up question. This keeps the model focused
  // on the missing dimension instead of repeating an idea already demonstrated.
  probeFocus: string
}

export interface Rubric {
  conceptId: string
  propositions: Proposition[]
}

export interface SkillTarget {
  conceptId: string
  propositionIds: string[]
}

export interface GiveawayResult {
  ok: boolean
  leaked: string[]
}
