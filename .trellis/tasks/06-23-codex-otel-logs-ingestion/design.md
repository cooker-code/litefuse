# Design

## Boundary

The feature keeps OTLP signal separation by adding a logs endpoint instead of overloading the traces endpoint:

```text
POST /api/public/otel/v1/logs
  -> parse OTLP ExportLogsServiceRequest
  -> convert Codex prompt logs to OTel resourceSpans
  -> OtelIngestionProcessor.publishToOtelIngestionQueue
  -> existing worker OTel ingestion path
```

## Components

| Component                                                           | Responsibility                                                                                             |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `web/src/pages/api/public/otel/v1/logs/index.ts`                    | HTTP auth, rate limit, body read, gzip, JSON/protobuf logs parsing, conversion invocation                  |
| `packages/shared/src/server/otel/CodexLogConverter.ts`              | Convert known agent prompt log records into generation spans, preserving native trace context when present |
| `packages/shared/src/server/otel/index.ts`                          | Export converter through the shared server barrel                                                          |
| `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts` | Verify conversion output survives existing ingestion event processing                                      |

## Contracts

- Input: OTLP logs `resourceLogs[]` from JSON or protobuf.
- Target log events:
  - Codex: `event.name = "codex.user_prompt"`.
  - Claude Code: `service.name = "claude-code"` with `event.name = "user_prompt"`, or explicit `event.name = "claude_code.user_prompt"`.
- Required prompt field: `prompt`.
- Source matching is owned by a `PromptLogHandler` list. Each handler defines:
  - matching rule
  - output span name
  - scope name
  - conversation/session id extraction
  - model extraction
  - allowlisted metadata
- Synthetic span fields:
  - `traceId`: native Codex log `traceId` when both native trace/span IDs exist; otherwise stable synthetic trace id
  - `parentSpanId`: native Codex log `spanId` when attached to the native trace
  - `spanId`: stable synthetic prompt span id, so the prompt row does not overwrite the native Codex span
  - `name`: `codex.user_prompt`
  - `kind`: internal span kind `1`
  - `langfuse.observation.type`: `generation`
  - `langfuse.trace.input`: prompt text
  - `langfuse.observation.input`: prompt text
  - `langfuse.trace.name`: `codex.user_prompt`
  - `langfuse.environment`: resource environment or `default`

## Privacy

The converter does not copy arbitrary log attributes into metadata. It writes only allowlisted source metadata such as conversation/session id, prompt length, original log trace/span id, event timestamp, and source marker.

`user.email` is intentionally excluded.

## Tradeoffs

- Converted prompt spans reuse the existing ingestion worker, so no new queue or Doris writer is needed.
- Deterministic prompt span IDs make repeated submissions stable for the same project/conversation/timestamp/prompt combination.
- Native trace attachment is used only when both native trace and span IDs are present; otherwise fallback stays isolated to avoid creating duplicate root rows in unrelated traces.
- Only known prompt logs are converted; generic OTLP logs remain ignored until a separate product design defines how logs should appear in Litefuse.
- Hermes currently uses the Langfuse SDK plugin path, not this OTLP logs converter. If Hermes later emits OTLP prompt logs, first capture an actual payload and add a dedicated handler rather than guessing the event shape.
