# Validate complete local CLI trace observability - Implementation Plan

## Phase 1: Baseline

1. Read current source files:
   - `CodexLogConverter.ts`
   - `OtelIngestionProcessor.ts`
   - `codexSpanSemantics.ts`
   - trace/session repository and UI service paths
   - existing CLI smoke scripts and validation reports
2. Read local tool config without exposing secrets:
   - Codex versions, doctor, OTEL config summary, Desktop/app-server state
   - Claude Code version and OTEL/env hooks
   - Hermes config check, doctor, config show, Langfuse settings
3. Verify Litefuse runtime:
   - dev server HTTP 200
   - OTEL logs/traces endpoints reachable
   - worker queue/Doris writer health from logs
4. Verify TablePro:
   - discover saved connections
   - connect to `litefuse-doris`
   - use TablePro for `events_full` queries
5. Record baseline in `validation.md`.

## Phase 2: Test Design

1. Ordinary answer test for each CLI:
   - fixed JSON response with unique `test_id`.
2. Tool call test for each CLI:
   - prefer a safe read-only file/shell operation against a temporary file or current directory.
   - do not create fake Litefuse data.
3. Error/failure test:
   - prefer a controlled invalid command/tool request that does not mutate state.
4. Document exact command, expected output, query predicate, and UI route.

## Phase 3: Execute Baseline Tests

1. Run the ordinary answer tests.
2. Query `events_full` via TablePro for each `test_id`.
3. Open each trace in Litefuse UI and record visible fields.
4. Run tool-call and error tests if the ordinary baseline is stable.
5. Record field matrix and screenshots/URLs.

## Phase 4: Decide Fixes

Only after baseline:

- If Codex native OTEL includes fields but Litefuse drops them, modify converter/processor and add targeted tests.
- If `events_full` has values but UI hides them, modify read/UI projection and add tests.
- If Codex native OTEL lacks assistant/tool body, record source limitation and evaluate fallback in a separate design note.

## Validation Commands

Use as applicable:

```bash
bash -n scripts/run-local-cli-observability-smoke.sh
node --check scripts/query-local-cli-observability-doris.mjs
node --check scripts/codex-litefuse-output-backfill.mjs
pnpm --filter @langfuse/shared run lint
pnpm --filter web run lint
pnpm --filter web run test -- --runInBand web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts
pnpm --filter web run test -- --runInBand web/src/__tests__/server/api/otel/otelMapping.servertest.ts
```

## Report Format

Append to `validation.md` after each test or edit:

- modification scope
- environment/config checks
- CLI commands, exit codes, key output
- TablePro query and result
- UI URL/screenshot and visible field matrix
- failure classification and next decision

## 2026-06-27 Implementation Notes

Implemented:

- `packages/shared/src/server/otel/CodexLogConverter.ts`
  - Convert `codex.assistant_output` OTEL log events into `GENERATION` observations.
  - Keep the event on the native Codex trace when trace/span context is supplied.
  - Parent the fallback output node to the native `codex.user_prompt` observation.
  - Set `langfuse.trace.output`, `langfuse.observation.input`, and `langfuse.observation.output`.
  - Mark metadata with `codex_output_fallback=true`, `codex_output_source=output_last_message`, and `codex_prompt_observation_id`.
- `scripts/codex-litefuse-output-backfill.mjs`
  - Replaced the old direct Doris `UPDATE` approach with public OTEL logs ingestion.
  - Uses Doris only to find the real native `codex.user_prompt` row for trace/span context.
  - Loads Litefuse keys from existing environment files without printing secrets.
  - Polls `events_full` after POST to prove ingestion became visible.
- `scripts/run-local-cli-observability-smoke.sh`
  - Added `--codex-output-fallback`, disabled by default.
  - When enabled for Codex ordinary smoke, posts the real `--output-last-message` text as a `codex.assistant_output` OTEL log.
- `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`
  - Added regression coverage for fallback output conversion on the native trace.
- `scripts/verify-local-cli-observability-ui.mjs`
  - Added `--page session` to verify Litefuse session detail pages from real
    `events_full` rows.
  - Includes a Postgres `trace_sessions` existence check for session pages,
    matching the current `SessionEventsPage` backend contract.
  - Keeps `--node-name` as a Doris selection hint on session pages instead of a
    visible-text requirement, because session detail renders I/O plus trace link
    and may not repeat every selected observation name.

Non-goals:

- Did not fake Codex native `codex.user_prompt.output`.
- Did not mutate Doris to fill empty output.
- Did not use hook output as the default path.
