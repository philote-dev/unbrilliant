import { parseRelayConfig } from "./config.js"
import { createRelayServer } from "./server.js"

const config = parseRelayConfig(process.env)
const port = Number(process.env.PORT ?? "8080")
const server = createRelayServer(config)

server.listen(port, () => {
  process.stdout.write(`poly-realtime-relay listening on ${port}\n`)
})

function shutdown(signal: string): void {
  server.close(() => {
    process.stdout.write(`poly-realtime-relay stopped after ${signal}\n`)
    process.exit(0)
  })
}

process.once("SIGINT", () => shutdown("SIGINT"))
process.once("SIGTERM", () => shutdown("SIGTERM"))
