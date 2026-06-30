# Remove Codex Desktop ingestion implementation plan

## Checklist

1. Back up local Codex config files before editing:
   - `/Users/blank/.codex/config.toml`
   - `/Users/blank/.codex/hooks.json`
2. Remove the active `[otel]` block from `/Users/blank/.codex/config.toml`.
3. Remove the `langfuse_hook.py` Stop hook entry from `/Users/blank/.codex/hooks.json`.
4. Remove or quarantine the obsolete `~/.codex/hooks/langfuse_hook.py` implementation if it is no longer referenced.
5. Update `CodexLogConverter.ts` so only non-Codex supported sources are converted.
6. Update `OtelIngestionProcessor.ts` to drop all Codex native telemetry spans before creating trace or observation events.
7. Remove Codex-specific output fallback/smoke paths that can intentionally post Codex data.
8. Update OTel ingestion spec to document the new “Codex source is not collected” contract.
9. Update tests:
   - Codex log events ignored.
   - Codex native spans dropped.
   - Claude Code mappings still pass.
10. Run focused checks and record validation output.

## Completed Changes

- Backed up `/Users/blank/.codex/config.toml` to
  `/Users/blank/.codex/config.toml.bak-remove-codex-20260627171433`.
- Backed up `/Users/blank/.codex/hooks.json` to
  `/Users/blank/.codex/hooks.json.bak-remove-codex-20260627171433`.
- Removed active Litefuse `[otel]` exporter config from
  `/Users/blank/.codex/config.toml`.
- Removed the active `langfuse_hook.py` Stop hook from
  `/Users/blank/.codex/hooks.json`.
- Quarantined the old hook implementation and pyc files under
  `/Users/blank/.codex/hooks.disabled/litefuse-20260627171433/`.
- Removed Codex log conversion support from
  `packages/shared/src/server/otel/CodexLogConverter.ts`; Claude Code prompt and
  raw API body logs remain supported.
- Changed `OtelIngestionProcessor` so Codex native telemetry sources are dropped
  before trace/observation event creation, including spans with input/output or
  error attributes.
- Removed Codex CLI/output fallback paths from local CLI observability scripts.
- Deleted the obsolete Codex output fallback backfill script.
- Updated the OTel ingestion spec with the new source-level disablement contract.
- Updated OTel tests so Codex logs are ignored, Codex native spans are dropped,
  and Claude Code mappings still pass.

## Validation Commands

```bash
pnpm --filter @langfuse/shared run lint
pnpm --filter web test -- web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts web/src/__tests__/server/api/otel/otelMapping.servertest.ts
```

If the repo test command differs, use the closest existing web server test command discovered from `package.json`.

## Validation Results

- Passed: `bash -n scripts/run-local-cli-observability-smoke.sh`.
- Passed: `node --check scripts/query-local-cli-observability-doris.mjs`.
- Passed: `node --check scripts/verify-local-cli-observability-ui.mjs`.
- Passed:
  `python3 ./.trellis/scripts/task.py validate .trellis/tasks/06-27-remove-codex-desktop-ingestion`.
- Passed targeted formatting check with local Prettier for touched TS/JS/MD
  files.
- Passed targeted shared eslint for touched shared OTel files.
- Passed targeted web eslint for touched OTel server tests.
- Passed shared typecheck:
  `../../node_modules/.bin/dotenv -e ../../.env -- ./node_modules/.bin/tsc --noEmit --incremental false`.
- Passed target Jest:
  `NODE_OPTIONS='--no-experimental-require-module' ../node_modules/.bin/dotenv -e ../.env.test -e ../.env -- ./node_modules/.bin/jest --verbose --runInBand --selectProjects server --runTestsByPath src/__tests__/server/api/otel/codexLogConverter.servertest.ts src/__tests__/server/api/otel/otelMapping.servertest.ts`.
- Passed active local config check:
  `rg -n "^\[otel\]|api/public/otel|langfuse_hook\.py|codex\.assistant_output|codex\.tool_result|codex\.user_prompt" /Users/blank/.codex/config.toml /Users/blank/.codex/hooks.json /Users/blank/.codex/hooks`.
- Full shared lint attempted with local eslint and failed only because existing
  warnings elsewhere exceed `--max-warnings 0`.
- Full worker lint attempted with local eslint and failed only because existing
  warnings elsewhere exceed `--max-warnings 0`.

## Risk Points

- The worktree already has related uncommitted Codex/Claude/Hermes observability changes. Do not revert unrelated Claude Code or sessions UI changes.
- Historical Doris rows are not removed by code changes.
- Current running Codex Desktop may need restart to reload the changed `~/.codex/config.toml`.
