import { SpanStatusCode, trace } from "@opentelemetry/api"
import {
  LLM_MODEL_NAME,
  LLM_SYSTEM,
  LLMSystem,
  OpenInferenceSpanKind,
  SemanticConventions,
} from "@arizeai/openinference-semantic-conventions"

const tracer = trace.getTracer("unbrilliant-openai")

export function traceOpenAIAudio<T>(
  operation: "speech" | "transcription",
  model: string,
  run: () => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(`openai.audio.${operation}`, async (span) => {
    span.setAttributes({
      [SemanticConventions.OPENINFERENCE_SPAN_KIND]: OpenInferenceSpanKind.LLM,
      [LLM_MODEL_NAME]: model,
      [LLM_SYSTEM]: LLMSystem.OPENAI,
    })

    try {
      const result = await run()
      span.setStatus({ code: SpanStatusCode.OK })
      return result
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : "OpenAI audio request failed",
      })
      if (error instanceof Error) span.recordException(error)
      throw error
    } finally {
      span.end()
    }
  })
}
