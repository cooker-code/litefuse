# Implementation Plan

## Completed Work

- [x] Add `convertOtelLogsToCodexPromptSpans` in shared OTel server code.
- [x] Export the converter from `packages/shared/src/server/otel/index.ts`.
- [x] Add `POST /api/public/otel/v1/logs` route.
- [x] Support JSON, protobuf, and gzip request handling.
- [x] Reuse `OtelIngestionProcessor.publishToOtelIngestionQueue`.
- [x] Add server test for prompt input and sensitive metadata filtering.
- [x] Preserve native Codex trace/span context for prompt logs when present, while keeping stable synthetic fallback for context-less logs.
- [x] Refactor prompt log conversion behind source-specific handlers.
- [x] Add Claude Code prompt log conversion for `service.name = claude-code` and `event.name = user_prompt`.
- [x] Install the Hermes Langfuse SDK dependency into the Hermes venv, restart Hermes gateway, and verify a Hermes trace in Litefuse.
- [x] Add a standalone Hermes support process document.

## Verification

Run before commit:

```bash
pnpm --filter web run test --testPathPatterns=codexLogConverter.servertest.ts
pnpm --filter web exec dotenv -e ../.env -- eslint src/pages/api/public/otel/v1/logs/index.ts src/__tests__/server/api/otel/codexLogConverter.servertest.ts --cache --cache-location .next/cache/eslint/ --max-warnings 0
pnpm --filter @langfuse/shared exec eslint src/server/otel/CodexLogConverter.ts src/server/otel/index.ts --cache --cache-location dist/.eslintcache --max-warnings 0
```

Use the project-pinned pnpm 9 binary in this local environment:

```bash
/Users/blank/.npm-global/bin/pnpm --filter web run test --testPathPatterns=codexLogConverter.servertest.ts
```

If lint command variants differ from package scripts, fall back to package-level lint:

```bash
pnpm --filter web run lint
pnpm --filter @langfuse/shared run lint
```

## Validation Evidence

- `convertOtelLogsToPromptSpans` regression first failed for Claude Code with `converted = 0`, then passed after handler implementation.
- `/Users/blank/.npm-global/bin/pnpm --filter web run test --testPathPatterns=codexLogConverter.servertest.ts` passed with 3 tests.
- `(cd packages/shared && /Users/blank/.npm-global/bin/pnpm exec vitest run src/server/doris/__tests__/formatDataForDoris.unit.test.ts)` passed with 29 tests.
- `/Users/blank/.npm-global/bin/pnpm --filter @langfuse/shared exec eslint src/server/otel/CodexLogConverter.ts src/server/otel/index.ts --cache --cache-location dist/.eslintcache --max-warnings 0` passed.
- `/Users/blank/.npm-global/bin/pnpm --filter web exec dotenv -e ../.env -- eslint src/pages/api/public/otel/v1/logs/index.ts src/__tests__/server/api/otel/codexLogConverter.servertest.ts --cache --cache-location .next/cache/eslint/ --max-warnings 0` passed.
- `/Users/blank/.npm-global/bin/pnpm --filter @langfuse/shared exec eslint src/server/otel/CodexLogConverter.ts src/server/otel/index.ts src/server/doris/client.ts src/server/doris/__tests__/formatDataForDoris.unit.test.ts --cache --cache-location dist/.eslintcache --max-warnings 0` passed.
- `/Users/blank/.npm-global/bin/pnpm --filter @langfuse/shared run typecheck` passed.
- `/Users/blank/.npm-global/bin/pnpm --filter web run typecheck` passed.
- `git diff --check` passed.
- Hermes support smoke passed:
  - installed `langfuse 4.12.0` into `/Users/blank/.hermes/hermes-agent/venv`
  - `hermes gateway restart` succeeded
  - `hermes -z '只回复 OK'` returned `OK`
  - Doris `events_full` contained `trace_name = "Hermes turn"` with `tags = ["hermes", "langfuse"]`, plus child generation `LLM call 1` with input/output present.

## Commit Boundary

Commit together:

- Trellis initialization/spec/docs for environment preparation.
- OTEL logs ingestion code and test.
- Remote migration config (`origin` fork, `upstream` original).

Do not include `.env`, build artifacts, `.next`, `dist`, or generated clients.
