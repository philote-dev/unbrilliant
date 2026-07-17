export interface CampaignMetrics {
  requestCount: number
  inputTokens: number
  outputTokens: number
  costInUSD: number
}

export interface MetricsClient {
  queryCampaign(campaignId: string): Promise<CampaignMetrics>
}

interface MetricsClientOptions {
  metricsUrl: string
  apiKey: string
  fetchImpl?: typeof fetch
  nowIso?: () => string
}

export class MetricsConfigurationError extends Error {}
export class MetricsAuthenticationError extends Error {}
export class MetricsUnavailableError extends Error {}
export class MetricsResponseError extends Error {}

function metricsEndpoint(value: string): URL {
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error()
    return url
  } catch {
    throw new MetricsConfigurationError("AI_METRICS_URL must be a full URL")
  }
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null
}

function parseMetrics(value: unknown): CampaignMetrics {
  if (typeof value !== "object" || value === null) {
    throw new MetricsResponseError("Metrics response was malformed")
  }
  const data = (value as Record<string, unknown>).data
  if (!Array.isArray(data)) {
    throw new MetricsResponseError("Metrics response was malformed")
  }
  if (data.length === 0) {
    return { requestCount: 0, inputTokens: 0, outputTokens: 0, costInUSD: 0 }
  }

  const total: CampaignMetrics = {
    requestCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    costInUSD: 0,
  }
  for (const item of data) {
    if (typeof item !== "object" || item === null) {
      throw new MetricsResponseError("Metrics response was malformed")
    }
    const row = item as Record<string, unknown>
    const requestCount = nonNegativeNumber(row.countModelName)
    const inputTokens = nonNegativeNumber(row.sumInputTokens)
    const outputTokens = nonNegativeNumber(row.sumOutputTokens)
    const costInUSD = nonNegativeNumber(row.sumCostInUSD)
    if (
      requestCount === null ||
      !Number.isInteger(requestCount) ||
      inputTokens === null ||
      outputTokens === null ||
      costInUSD === null
    ) {
      throw new MetricsResponseError("Metrics response was malformed")
    }
    total.requestCount += requestCount
    total.inputTokens += inputTokens
    total.outputTokens += outputTokens
    total.costInUSD += costInUSD
  }
  return total
}

export function createTrueFoundryMetricsClient({
  metricsUrl,
  apiKey,
  fetchImpl = fetch,
  nowIso = () => new Date().toISOString(),
}: MetricsClientOptions): MetricsClient {
  const endpoint = metricsEndpoint(metricsUrl)
  return {
    async queryCampaign(campaignId) {
      let response: Response
      try {
        response = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            startTs: "1970-01-01T00:00:00.000Z",
            endTs: nowIso(),
            datasource: "modelMetrics",
            type: "distribution",
            aggregations: [
              { type: "count", column: "modelName" },
              { type: "sum", column: "inputTokens" },
              { type: "sum", column: "outputTokens" },
              { type: "sum", column: "costInUSD" },
            ],
            groupBy: [],
            filters: [
              {
                metadataKey: "campaign",
                operator: "IN",
                value: [campaignId],
              },
            ],
          }),
        })
      } catch {
        throw new MetricsUnavailableError("Metrics API unavailable")
      }

      if (response.status === 401 || response.status === 403) {
        throw new MetricsAuthenticationError(
          "Metrics API authentication failed",
        )
      }
      if (!response.ok) {
        throw new MetricsUnavailableError("Metrics API unavailable")
      }

      let body: unknown
      try {
        body = await response.json()
      } catch {
        throw new MetricsResponseError("Metrics response was malformed")
      }
      return parseMetrics(body)
    },
  }
}
