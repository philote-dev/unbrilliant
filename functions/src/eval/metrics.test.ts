import { describe, expect, it, vi } from "vitest"
import {
  MetricsAuthenticationError,
  MetricsResponseError,
  MetricsUnavailableError,
  createTrueFoundryMetricsClient,
} from "./metrics"

const METRICS_URL =
  "https://metrics.test/api/svc/v1/llm-gateway/metrics/query"

describe("createTrueFoundryMetricsClient", () => {
  it("queries cumulative campaign count, tokens, and cost", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              countModelName: 3,
              sumInputTokens: 120,
              sumOutputTokens: 30,
              sumCostInUSD: 0.75,
            },
          ],
        }),
        { status: 200 },
      ),
    )
    const client = createTrueFoundryMetricsClient({
      metricsUrl: METRICS_URL,
      apiKey: "metrics-key-do-not-record",
      fetchImpl,
      nowIso: () => "2026-07-16T13:00:00.000Z",
    })

    await expect(client.queryCampaign("campaign-reviewed")).resolves.toEqual({
      requestCount: 3,
      inputTokens: 120,
      outputTokens: 30,
      costInUSD: 0.75,
    })

    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit
    const body = JSON.parse(String(init.body))
    expect(body).toMatchObject({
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
          value: ["campaign-reviewed"],
        },
      ],
    })
  })

  it.each([
    [401, MetricsAuthenticationError],
    [403, MetricsAuthenticationError],
    [404, MetricsUnavailableError],
  ])("redacts HTTP %s response details", async (status, ErrorType) => {
    const unsafeBody = "raw-provider-body-do-not-record"
    const unsafeKey = "metrics-key-do-not-record"
    const client = createTrueFoundryMetricsClient({
      metricsUrl: METRICS_URL,
      apiKey: unsafeKey,
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: unsafeBody }), { status }),
      ),
      nowIso: () => "2026-07-16T13:00:00.000Z",
    })

    const error = await client.queryCampaign("campaign-reviewed").catch(
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(ErrorType)
    expect(String(error)).not.toContain(unsafeBody)
    expect(String(error)).not.toContain(unsafeKey)
    expect(String(error)).not.toContain(METRICS_URL)
  })

  it("rejects malformed numeric cost data", async () => {
    const client = createTrueFoundryMetricsClient({
      metricsUrl: METRICS_URL,
      apiKey: "metrics-key-do-not-record",
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              {
                countModelName: 1,
                sumInputTokens: 10,
                sumOutputTokens: 2,
                sumCostInUSD: "not-a-number",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
      nowIso: () => "2026-07-16T13:00:00.000Z",
    })

    await expect(
      client.queryCampaign("campaign-reviewed"),
    ).rejects.toBeInstanceOf(MetricsResponseError)
  })
})
