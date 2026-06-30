# Validation

## 2026-06-27 08:20:00 CST - inherited baseline from `06-27-local-cli-observability-tests`

### Baseline Boundary

| Layer | Result | Evidence |
| --- | --- | --- |
| Environment | pass after repair | Local dev worker restarted with `NO_PROXY/no_proxy` containing `10.128.9.197`; `DorisWriter.flush` succeeds for `events_full`; queue reaches `q=0`; no new 502 in checked tail. |
| Codex CLI smoke | pass | `codex exec --skip-git-repo-check --ephemeral --color never --sandbox read-only --output-last-message ...` returned `{"ok":true,"tool":"codex","test_id":"lf-cli-obs-codex-20260627T001227Z"}`. |
| OTEL HTTP ingress | pass | Dev log shows repeated `POST /api/public/otel/v1/logs 200` and `POST /api/public/otel/v1/traces 200` during the smoke window. |
| Doris `events_full` by smoke `test_id` | fail | `scripts/query-local-cli-observability-doris.mjs --since-minutes 120 lf-cli-obs-codex-20260627T001227Z` found 0 rows. |
| Doris recent Codex spans | partial | Recent `codex-app-server` / `Codex Desktop` spans exist in `events_full`, but grouped checks from `2026-06-27 00:12:00 UTC` onward show `input_rows=0` and `output_rows=0` for inspected Codex span families. |
| UI search by smoke `test_id` | fail | Browser URL `/project/cmqqjxc3t0006zg06sphv0scq/traces?search=lf-cli-obs-codex-20260627T001227Z` displayed `No results.` |
| UI trace detail | fail | Browser URL `/project/cmqqjxc3t0006zg06sphv0scq/traces/5452b06144c3ff9a1a3f84c1a69d7259` showed `Looks like this trace didn't receive an input or output.`, `Input null`, `Output undefined`. |

### Current Conclusion

The blocker is no longer Doris availability or Litefuse UI reachability. Codex telemetry reaches Litefuse as spans, but the smoke prompt/test_id is not present in queryable/UI-visible data, and contemporaneous Codex trace input/output remain empty.

Next diagnostic step: inspect the raw shape that Litefuse receives from Codex logs/traces and compare it with `CodexLogConverter.ts` and `OtelIngestionProcessor.ts` mapping expectations.

## 2026-06-27 08:49:00 CST - Codex output backfill fixed and verified

### Changes

| File | Purpose |
| --- | --- |
| `scripts/query-local-cli-observability-doris.mjs` | Fixed false-negative Doris lookback by using UTC event time `COALESCE(event_ts, start_time)` instead of local-time `NOW()`; added `--test-id`. |
| `scripts/codex-litefuse-output-backfill.mjs` | Added read/write helper that finds the latest `codex.user_prompt` row by Codex `session_id` and writes Stop hook `last_assistant_message` to `events_full.output`. |
| `/Users/blank/.codex/hooks/langfuse_hook.py` | Added fail-open Codex output backfill call after the existing session sync path. Prompt input remains sourced from Codex OTEL; assistant output comes from Codex Stop hook payload. |

### Root Cause

| Boundary | Result | Evidence |
| --- | --- | --- |
| Environment / worker / Doris | pass | Dev worker flushes to `events_full`; query script can read/write Doris directly with remote VM config. |
| Test harness | fixed | Old `start_time >= DATE_SUB(NOW(), ...)` compared UTC event rows with local `NOW()` and caused false 0-row reports. New query found the original Codex row. |
| Codex OTEL prompt log | source limitation for output | Raw Codex OTEL `codex.user_prompt` contains prompt input and session metadata but no assistant output. |
| Codex Stop hook | usable output source | Debug payload contains `session_id` and `last_assistant_message`; ephemeral `codex exec` has `transcript_path=None`. |
| Litefuse UI | pass after hook backfill | Codex trace detail now shows prompt input and assistant output instead of `undefined`. |

### Verification Commands

| Command | Result |
| --- | --- |
| `bash -n scripts/run-local-cli-observability-smoke.sh` | pass |
| `node --check scripts/query-local-cli-observability-doris.mjs` | pass |
| `node --check scripts/codex-litefuse-output-backfill.mjs` | pass |
| `python3 -m py_compile /Users/blank/.codex/hooks/langfuse_hook.py` | pass |
| `printf '{...}' \| node scripts/codex-litefuse-output-backfill.mjs --attempts 1 --delay-ms 0` | pass; returned `already-set` for debug session `019f0686-9001-7c71-a0af-94e350c04372`. |
| `./scripts/run-local-cli-observability-smoke.sh --doris-since-minutes 240` | pass; generated run id `20260627T004708Z`. |

### Doris Evidence

| Tool | test_id | trace_id | input | output | conclusion |
| --- | --- | --- | --- | --- | --- |
| Claude Code | `lf-cli-obs-claude-code-20260627T004708Z` | `6a7ecee92758d1a937b5d015aa310121` | yes | yes | existing path still works |
| Codex | `lf-cli-obs-codex-20260627T004708Z` | `c2a55c99c3d533d580caf4af8eb12658` | yes | yes | fixed; output populated from Stop hook |
| Hermes | `lf-cli-obs-hermes-20260627T004708Z` | `bb524e3db6b48aa9b02b6379d8be4b47` | yes | yes | existing path still works |

Representative Codex row:

```text
codex.user_prompt GENERATION
input=Return exactly this minified JSON object and no markdown: {"ok":true,"tool":"codex","test_id":"lf-cli-obs-codex-20260627T004708Z"}
output={"content":{"ok":1,"test_id":"lf-cli-obs-codex-20260627T004708Z","tool":"codex"},"role":"assistant"}
```

### UI Evidence

Browser verification used local Chrome with demo login `demo@litefuse.ai` and opened the real project trace URLs.

| Tool | Trace URL | UI result | Screenshot |
| --- | --- | --- | --- |
| Claude Code | `/project/cmqqjxc3t0006zg06sphv0scq/traces/6a7ecee92758d1a937b5d015aa310121` | `Input` contains prompt/test_id; `Output` contains assistant message object. | `/tmp/litefuse-final-claude-code-trace-ui.png` |
| Codex | `/project/cmqqjxc3t0006zg06sphv0scq/traces/c2a55c99c3d533d580caf4af8eb12658` | `Input` contains prompt/test_id; `Output` contains `{ ok, test_id, tool }` and `role="assistant"`; no `undefined`. | `/tmp/litefuse-final-codex-trace-ui.png` |
| Hermes | `/project/cmqqjxc3t0006zg06sphv0scq/traces/bb524e3db6b48aa9b02b6379d8be4b47` | `User` contains prompt/test_id; `Assistant` contains `{ ok, tool, test_id }`; no `undefined`. | `/tmp/litefuse-final-hermes-trace-ui.png` |

### Residual Risks

- The Codex output path depends on the global Stop hook and the repo script path `/Users/blank/wangliang/gitcode/litefuse/scripts/codex-litefuse-output-backfill.mjs`. If the repo moves, set `CODEX_LITEFUSE_REPO`.
- `codex exec --ephemeral` still has `transcript_path=None`; this fix intentionally uses `last_assistant_message` instead of transcript parsing for Codex output.
- Codex smoke still logs unrelated MCP startup warnings for `bigdata-mcp.zhenguanyu.com`; they do not block CLI output or Litefuse ingestion.
