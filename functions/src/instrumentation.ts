import { OpenAIInstrumentation } from "@arizeai/openinference-instrumentation-openai"
import { onInit } from "firebase-functions/v2/core"
import { NodeSDK } from "@opentelemetry/sdk-node"
import { getAdminApp } from "./firebaseAdmin"

const openAIInstrumentation = new OpenAIInstrumentation({
  traceConfig: {
    hideInputs: true,
    hideOutputs: true,
  },
})

// Register the module hook before routes load the OpenAI SDK. The exporter is
// ESM-only, so Firebase's async initialization hook loads it before requests.
openAIInstrumentation.enable()

onInit(async () => {
  getAdminApp()

  const { createFirebaseSpanExporter } = await import("@agentpond/firebase")
  const sdk = new NodeSDK({
    serviceName: "unbrilliant-functions",
    traceExporter: createFirebaseSpanExporter(),
    instrumentations: [openAIInstrumentation],
  })

  sdk.start()
})
