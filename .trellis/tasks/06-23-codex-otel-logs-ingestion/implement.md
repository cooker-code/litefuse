# Implementation Plan

## Completed Work

- [x] Add `convertOtelLogsToCodexPromptSpans` in shared OTel server code.
- [x] Export the converter from `packages/shared/src/server/otel/index.ts`.
- [x] Add `POST /api/public/otel/v1/logs` route.
- [x] Support JSON, protobuf, and gzip request handling.
- [x] Reuse `OtelIngestionProcessor.publishToOtelIngestionQueue`.
- [x] Add server test for prompt input and sensitive metadata filtering.

## Verification

Run before commit:

```bash
pnpm --filter web run test --testPathPatterns=codexLogConverter.servertest.ts
pnpm --filter web run lint --file src/pages/api/public/otel/v1/logs/index.ts --file src/__tests__/server/api/otel/codexLogConverter.servertest.ts
pnpm --filter @langfuse/shared run lint --file src/server/otel/CodexLogConverter.ts --file src/server/otel/index.ts
```

If lint command variants differ from package scripts, fall back to package-level lint:

```bash
pnpm --filter web run lint
pnpm --filter @langfuse/shared run lint
```

## Commit Boundary

Commit together:

- Trellis initialization/spec/docs for environment preparation.
- OTEL logs ingestion code and test.
- Remote migration config (`origin` fork, `upstream` original).

Do not include `.env`, build artifacts, `.next`, `dist`, or generated clients.
