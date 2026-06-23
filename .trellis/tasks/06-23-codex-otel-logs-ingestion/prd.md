# Add Codex OTEL logs ingestion for prompt inputs

## Goal

Convert Codex codex.user_prompt OTLP logs into Litefuse trace/generation input events through the existing OTel ingestion pipeline.

## Requirements

- Add a public OTLP logs endpoint at `web/src/pages/api/public/otel/v1/logs/index.ts`.
- Accept OTLP logs exported as JSON or protobuf, including gzip-compressed requests.
- Convert only `codex.user_prompt` log records with a prompt into synthetic OTel spans.
- Preserve the existing OTel ingestion queue and processor; do not introduce a parallel Doris write path.
- Make prompt text visible as trace and generation input through existing ingestion event conversion.
- Generate stable synthetic trace/span IDs when Codex logs do not provide native span identity.
- Avoid retaining sensitive user email metadata from Codex log attributes.
- Add a focused server test covering conversion and processor compatibility.

## Acceptance Criteria

- [x] Shared converter outputs resource spans accepted by `OtelIngestionProcessor`.
- [x] Converted trace and generation events contain the prompt as input.
- [x] Sensitive `user.email` content does not appear in trace metadata.
- [x] Non-Codex or prompt-less logs are ignored by conversion.
- [x] Endpoint returns `400` for unreadable or unparsable request bodies.
- [x] Targeted web server test passes.

## Notes

- Existing local code changes already implement this task; this Trellis task records the requirement and validation boundary before commit.
- Relevant code paths:
  - `packages/shared/src/server/otel/CodexLogConverter.ts`
  - `packages/shared/src/server/otel/index.ts`
  - `web/src/pages/api/public/otel/v1/logs/index.ts`
  - `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`
