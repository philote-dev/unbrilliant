import { createServer, type IncomingMessage, type Server } from "node:http"
import type { Duplex } from "node:stream"
import WebSocket, { WebSocketServer } from "ws"
import type { RelayConfig } from "./config.js"
import { ConnectionLimiter, isAllowedOrigin } from "./protocol.js"
import { RelaySession, type RelaySocket } from "./session.js"
import { HmacTicketValidator, InMemoryReplayStore, type RelayTicketValidator } from "./tickets.js"
import { createGatewayConnectionOptions } from "./truefoundry.js"

export interface RelayServerDependencies {
  ticketValidator: RelayTicketValidator
  gatewayFactory: (model: string) => Promise<RelaySocket>
}

export function relayMaxPayloadBytes(maxAudioBytes: number): number {
  return Math.max(65_536, Math.ceil((maxAudioBytes * 4) / 3) + 1_024)
}

export function createRelayServer(
  config: RelayConfig,
  dependencies: RelayServerDependencies = {
    ticketValidator: new HmacTicketValidator(config.ticketSecret, new InMemoryReplayStore()),
    gatewayFactory: createGatewayFactory(config),
  },
): Server {
  const limiter = new ConnectionLimiter({
    maxConnections: config.maxConnections,
    maxConnectionsPerOrigin: config.maxConnectionsPerOrigin,
  })
  const websocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: relayMaxPayloadBytes(config.maxAudioBytes),
  })
  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
      response.end(JSON.stringify({ status: "ok" }))
      return
    }
    response.writeHead(404)
    response.end()
  })

  server.on("upgrade", (request, socket, head) => {
    const origin = headerValue(request, "origin")
    const path = new URL(request.url ?? "/", "http://localhost").pathname
    if (!origin || path !== "/realtime" || !isAllowedOrigin(origin, config.allowedOrigins)) {
      rejectUpgrade(socket, 403)
      return
    }
    if (!limiter.tryAcquire(origin)) {
      rejectUpgrade(socket, 429)
      return
    }
    websocketServer.handleUpgrade(request, socket, head, (browser) => {
      websocketServer.emit("connection", browser, request)
    })
  })

  websocketServer.on("connection", (browser: WebSocket, request: IncomingMessage) => {
    const origin = headerValue(request, "origin")
    if (!origin) {
      browser.close(1008, "origin_required")
      return
    }
    let released = false
    const release = () => {
      if (released) return
      released = true
      limiter.release(origin)
    }
    browser.once("close", release)
    new RelaySession({
      browser: browser as unknown as RelaySocket,
      origin,
      ticketValidator: dependencies.ticketValidator,
      gatewayFactory: dependencies.gatewayFactory,
      idleTimeoutMs: config.idleTimeoutMs,
      maxAudioBytes: config.maxAudioBytes,
      allowedModels: config.allowedModels,
    })
  })

  return server
}

function createGatewayFactory(config: RelayConfig): (model: string) => Promise<RelaySocket> {
  return (model) => {
    const options = createGatewayConnectionOptions({
      baseUrl: config.gatewayBaseUrl,
      apiKey: config.apiKey,
      model,
    })
    return new Promise((resolve, reject) => {
      const gateway = new WebSocket(options.url, {
        headers: options.headers,
        handshakeTimeout: options.handshakeTimeoutMs,
      })
      gateway.once("open", () => resolve(gateway as unknown as RelaySocket))
      gateway.once("error", reject)
    })
  }
}

function headerValue(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name]
  return typeof value === "string" ? value : undefined
}

function rejectUpgrade(socket: Duplex, statusCode: number): void {
  socket.write(`HTTP/1.1 ${statusCode} ${statusCode === 429 ? "Too Many Requests" : "Forbidden"}\r\nConnection: close\r\n\r\n`)
  socket.destroy()
}
