import type { CampaignMetrics } from "./metrics"

export type EvalFeature = "hint" | "score" | "probe"

export interface EvalFixture {
  id: string
  feature: EvalFeature
  expected: Record<string, string>
  input: Record<string, unknown>
}

export interface EvalAttempt {
  fixtureId: string
  feature: EvalFeature
  model: string
  repetition: number
  passed: boolean
  reasons: string[]
  durationMs: number
  inputTokens: number | null
  outputTokens: number | null
  costUsd?: number | null
}

export interface ModelSummary {
  model: string
  attempts: number
  passed: number
  passRate: number
  p95DurationMs: number
  inputTokens: number
  outputTokens: number
  reportedCostUsd: number | null
}

export interface EvalReport {
  campaignId: string
  runId: string
  startedAt: string
  models: string[]
  requestCap: number
  requestCount: number | null
  budgetCapUsd: number
  campaignMetrics: CampaignMetrics | null
  attempts: EvalAttempt[]
  summaries: ModelSummary[]
}
