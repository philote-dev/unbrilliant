import { createHmac, timingSafeEqual } from "node:crypto"

export interface RelayTicket {
  exp: number
  nonce: string
  model: string
  origin: string
}

export interface RelayTicketValidator {
  consume(
    signedTicket: string,
    context: { origin: string; now?: number },
  ): Promise<RelayTicket>
}

export interface TicketReplayStore {
  consume(nonce: string, expiresAt: number, now: number): Promise<boolean>
}

export class TicketValidationError extends Error {
  constructor(
    readonly code:
      | "ticket_invalid"
      | "ticket_expired"
      | "ticket_origin_mismatch"
      | "ticket_replayed",
  ) {
    super(code)
    this.name = "TicketValidationError"
  }
}

export class InMemoryReplayStore implements TicketReplayStore {
  private readonly nonces = new Map<string, number>()

  async consume(nonce: string, expiresAt: number, now: number): Promise<boolean> {
    for (const [storedNonce, storedExpiry] of this.nonces) {
      if (storedExpiry <= now) this.nonces.delete(storedNonce)
    }
    if (this.nonces.has(nonce)) return false
    this.nonces.set(nonce, expiresAt)
    return true
  }

  async has(nonce: string, now: number): Promise<boolean> {
    for (const [storedNonce, storedExpiry] of this.nonces) {
      if (storedExpiry <= now) this.nonces.delete(storedNonce)
    }
    return this.nonces.has(nonce)
  }
}

export class HmacTicketValidator implements RelayTicketValidator {
  constructor(
    private readonly secret: string,
    private readonly replayStore: TicketReplayStore,
  ) {}

  async consume(
    signedTicket: string,
    { origin, now = Date.now() }: { origin: string; now?: number },
  ): Promise<RelayTicket> {
    const ticket = verifyTicketSignature(signedTicket, this.secret)
    if (ticket.exp <= now) throw new TicketValidationError("ticket_expired")
    if (ticket.origin !== origin) throw new TicketValidationError("ticket_origin_mismatch")
    if (!(await this.replayStore.consume(ticket.nonce, ticket.exp, now))) {
      throw new TicketValidationError("ticket_replayed")
    }
    return ticket
  }
}

export function signRelayTicket(ticket: RelayTicket, secret: string): string {
  assertTicket(ticket)
  const header = encodeJson({ alg: "HS256", typ: "JWT" })
  const payload = encodeJson(ticket)
  const signature = sign(`${header}.${payload}`, secret)
  return `${header}.${payload}.${signature}`
}

function verifyTicketSignature(signedTicket: string, secret: string): RelayTicket {
  const parts = signedTicket.split(".")
  if (parts.length !== 3) throw new TicketValidationError("ticket_invalid")
  const [header, payload, suppliedSignature] = parts
  const parsedHeader = decodeJson(header)
  if (
    !parsedHeader ||
    parsedHeader.alg !== "HS256" ||
    parsedHeader.typ !== "JWT" ||
    Object.keys(parsedHeader).length !== 2
  ) {
    throw new TicketValidationError("ticket_invalid")
  }

  const expectedSignature = sign(`${header}.${payload}`, secret)
  if (!sameSignature(suppliedSignature, expectedSignature)) {
    throw new TicketValidationError("ticket_invalid")
  }

  const parsedTicket = decodeJson(payload)
  if (!isRelayTicket(parsedTicket)) throw new TicketValidationError("ticket_invalid")
  return parsedTicket
}

function assertTicket(ticket: RelayTicket): void {
  if (!isRelayTicket(ticket)) throw new TypeError("Invalid relay ticket")
}

function isRelayTicket(value: unknown): value is RelayTicket {
  if (!value || typeof value !== "object") return false
  const ticket = value as Record<string, unknown>
  return (
    Object.keys(ticket).length === 4 &&
    typeof ticket.exp === "number" &&
    Number.isSafeInteger(ticket.exp) &&
    ticket.exp > 0 &&
    typeof ticket.nonce === "string" &&
    ticket.nonce.length > 0 &&
    typeof ticket.model === "string" &&
    ticket.model.length > 0 &&
    typeof ticket.origin === "string" &&
    ticket.origin.length > 0
  )
}

function encodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url")
}

function decodeJson(value: string): Record<string, unknown> | null {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"))
    return decoded && typeof decoded === "object" && !Array.isArray(decoded)
      ? (decoded as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url")
}

function sameSignature(received: string, expected: string): boolean {
  const receivedBytes = Buffer.from(received)
  const expectedBytes = Buffer.from(expected)
  return (
    receivedBytes.byteLength === expectedBytes.byteLength &&
    timingSafeEqual(receivedBytes, expectedBytes)
  )
}
