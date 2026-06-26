# Add agent OTEL logs ingestion for prompt inputs

## Goal

Convert agent prompt logs into Litefuse trace/generation input events through the existing OTel ingestion pipeline.

Initial supported sources:

- Codex `codex.user_prompt` OTLP logs.
- Claude Code `user_prompt` OTLP logs emitted by the `claude-code` service.

## Requirements

- Add a public OTLP logs endpoint at `web/src/pages/api/public/otel/v1/logs/index.ts`.
- Accept OTLP logs exported as JSON or protobuf, including gzip-compressed requests.
- Convert only known prompt log records with a prompt into OTel generation spans.
- Keep source-specific matching and metadata in small handlers so future sources such as Hermes can be added from observed payload samples instead of hard-coding every branch in one condition.
- Preserve the existing OTel ingestion queue and processor; do not introduce a parallel Doris write path.
- Make prompt text visible as trace and generation input through existing ingestion event conversion.
- Attach prompt spans to the native Codex trace/span context when the log record provides it, so the prompt appears in the same chain as the agent turn.
- Generate stable synthetic trace/span IDs when Codex logs do not provide native span identity.
- Avoid retaining sensitive user email metadata from Codex log attributes.
- Add focused server tests covering conversion and processor compatibility.
- Separately record the Hermes-to-Litefuse support process and runtime validation evidence.

## Acceptance Criteria

- [x] Shared converter outputs resource spans accepted by `OtelIngestionProcessor`.
- [x] Converted trace and generation events contain the prompt as input.
- [x] Prompt logs with native Codex span context remain on the same trace as the agent turn.
- [x] Sensitive `user.email` content does not appear in trace metadata.
- [x] Non-Codex or prompt-less logs are ignored by conversion.
- [x] Claude Code `user_prompt` logs from `service.name = claude-code` are converted into prompt input spans.
- [x] Endpoint returns `400` for unreadable or unparsable request bodies.
- [x] Targeted web server test passes.
- [x] Hermes support steps are documented with the installed dependency, restart path, and Doris verification evidence.

## Notes

- Existing local code changes already implement this task; this Trellis task records the requirement and validation boundary before commit.
- Relevant code paths:
  - `packages/shared/src/server/otel/CodexLogConverter.ts`
  - `packages/shared/src/server/otel/index.ts`
  - `web/src/pages/api/public/otel/v1/logs/index.ts`
  - `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`
- Hermes support process:
  - `.trellis/tasks/06-23-codex-otel-logs-ingestion/hermes-litefuse-support.md`
