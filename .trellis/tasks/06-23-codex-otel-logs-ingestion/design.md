# Design

## Boundary

The feature keeps OTLP signal separation by adding a logs endpoint instead of overloading the traces endpoint:

```text
POST /api/public/otel/v1/logs
  -> parse OTLP ExportLogsServiceRequest
  -> convert Codex prompt logs to synthetic OTel resourceSpans
  -> OtelIngestionProcessor.publishToOtelIngestionQueue
  -> existing worker OTel ingestion path
```

## Components

| Component | Responsibility |
| --- | --- |
| `web/src/pages/api/public/otel/v1/logs/index.ts` | HTTP auth, rate limit, body read, gzip, JSON/protobuf logs parsing, conversion invocation |
| `packages/shared/src/server/otel/CodexLogConverter.ts` | Convert `codex.user_prompt` log records into synthetic generation spans |
| `packages/shared/src/server/otel/index.ts` | Export converter through the shared server barrel |
| `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts` | Verify conversion output survives existing ingestion event processing |

## Contracts

- Input: OTLP logs `resourceLogs[]` from JSON or protobuf.
- Target log event: `event.name = "codex.user_prompt"`.
- Required prompt field: `prompt`.
- Synthetic span fields:
  - `name`: `codex.user_prompt`
  - `kind`: internal span kind `1`
  - `langfuse.observation.type`: `generation`
  - `langfuse.observation.input`: prompt text
  - `langfuse.trace.name`: `codex.user_prompt`
  - `langfuse.environment`: resource environment or `default`

## Privacy

The converter does not copy arbitrary log attributes into metadata. It writes only allowlisted Codex metadata such as conversation id, prompt length, original log trace/span id, event timestamp, and originator.

`user.email` is intentionally excluded.

## Tradeoffs

- Synthetic spans reuse the existing ingestion worker, so no new queue or Doris writer is needed.
- Deterministic IDs make repeated submissions stable for the same project/conversation/timestamp/prompt combination.
- Only Codex prompt logs are converted; generic OTLP logs remain ignored until a separate product design defines how logs should appear in Litefuse.
