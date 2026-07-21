import {
  normalizeGatewayEvent,
  parseBrowserEvent,
  RelayProtocolError,
  toGatewayAudioAppend,
  toGatewayTranscriptionSessionUpdate,
} from "./protocol.js"
import type { RelayTicketValidator } from "./tickets.js"

export interface RelaySocket {
  send(message: string): void
  close(code?: number, reason?: string): void
  on(event: "message", listener: (message: unknown) => void): void
  on(event: "close" | "error", listener: () => void): void
}

export interface RelaySessionOptions {
  browser: RelaySocket
  origin: string
  ticketValidator: RelayTicketValidator
  gatewayFactory: (model: string) => Promise<RelaySocket>
  idleTimeoutMs: number
  maxAudioBytes?: number
  allowedModels?: ReadonlySet<string>
}

/**
 * Owns a single browser-to-gateway session. It accepts no browser credentials:
 * the first browser message must provide the one-time relay ticket.
 */
export class RelaySession {
  private started = false
  private gatewayReady = false
  private closed = false
  private gateway: RelaySocket | null = null
  private idleTimer: NodeJS.Timeout | null = null

  constructor(private readonly options: RelaySessionOptions) {
    options.browser.on("message", (message) => {
      void this.handleBrowserMessage(asText(message))
    })
    options.browser.on("close", () => this.shutdown(false, true))
    options.browser.on("error", () => this.shutdown(false, true))
    this.resetIdleTimer()
  }

  close(): void {
    this.shutdown(true, true)
  }

  private async handleBrowserMessage(raw: string): Promise<void> {
    if (this.closed) return
    try {
      const event = parseBrowserEvent(raw, {
        started: this.started,
        maxAudioBytes: this.options.maxAudioBytes,
      })
      this.resetIdleTimer()

      if (event.type === "relay.start") {
        this.started = true
        const ticket = await this.options.ticketValidator.consume(event.ticket, {
          origin: this.options.origin,
        })
        if (this.closed) return
        if (this.options.allowedModels && !this.options.allowedModels.has(ticket.model)) {
          this.shutdown(true, false, 1008, "unsupported_model")
          return
        }
        try {
          this.gateway = await this.options.gatewayFactory(ticket.model)
        } catch {
          this.shutdown(true, false, 1011, "gateway_failure")
          return
        }
        if (this.closed) {
          this.gateway.close(1000, "browser_closed")
          return
        }
        this.bindGateway(this.gateway)
        this.gateway.send(
          JSON.stringify(toGatewayTranscriptionSessionUpdate(ticket.model)),
        )
        return
      }

      if (!this.gateway || !this.gatewayReady) {
        throw new RelayProtocolError("start_required")
      }
      this.gateway.send(JSON.stringify(toGatewayAudioAppend(event)))
    } catch (error) {
      this.closeForError(error)
    }
  }

  private bindGateway(gateway: RelaySocket): void {
    gateway.on("message", (message) => {
      this.resetIdleTimer()
      try {
        const event = normalizeGatewayEvent(JSON.parse(asText(message)))
        if (!event) return
        if (event.type === "relay.ready") this.gatewayReady = true
        this.options.browser.send(JSON.stringify(event))
      } catch {
        // A non-JSON gateway frame has no browser equivalent.
      }
    })
    gateway.on("close", () => this.shutdown(true, false, 1011, "gateway_closed"))
    gateway.on("error", () => this.shutdown(true, false, 1011, "gateway_failure"))
  }

  private closeForError(error: unknown): void {
    const isTicketFailure =
      error instanceof Error &&
      "code" in error &&
      typeof error.code === "string" &&
      error.code.startsWith("ticket_")
    this.shutdown(true, true, isTicketFailure ? 1008 : 1003, isTicketFailure ? "invalid_ticket" : "invalid_message")
  }

  private resetIdleTimer(): void {
    if (this.closed) return
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      this.shutdown(true, true, 1000, "idle_timeout")
    }, this.options.idleTimeoutMs)
    this.idleTimer.unref()
  }

  private shutdown(
    closeBrowser: boolean,
    closeGateway: boolean,
    code = 1000,
    reason = "closed",
  ): void {
    if (this.closed) return
    this.closed = true
    if (this.idleTimer) clearTimeout(this.idleTimer)
    if (closeBrowser) this.options.browser.close(code, reason)
    if (closeGateway) this.gateway?.close(code, reason)
  }
}

function asText(message: unknown): string {
  if (typeof message === "string") return message
  if (Buffer.isBuffer(message)) return message.toString("utf8")
  return String(message)
}
