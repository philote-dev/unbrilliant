export interface GatewayConnectionOptions {
  url: string
  headers: { Authorization: string }
  handshakeTimeoutMs: number
}

export function createGatewayConnectionOptions({
  baseUrl,
  apiKey,
  model,
}: {
  baseUrl: string
  apiKey: string
  model: string
}): GatewayConnectionOptions {
  const url = new URL(`${baseUrl.replace(/\/+$/, "")}/v1/realtime`)
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
  url.searchParams.set("model", model)
  return {
    url: url.toString(),
    headers: { Authorization: `Bearer ${apiKey}` },
    handshakeTimeoutMs: 15_000,
  }
}
