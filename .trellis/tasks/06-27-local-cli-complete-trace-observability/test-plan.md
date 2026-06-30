# Local CLI Litefuse Observability Test Plan

## Scope

本计划用于验证本机 Codex、Claude Code、Hermes 三种 CLI 的真实调用是否能在 Litefuse 中形成可追踪 turn 证据。测试数据必须来自真实 CLI 执行和真实 ingestion/API 流程，不插入模拟 trace。

## Shared Preconditions

- Litefuse dev server: `http://127.0.0.1:3000`
- OTEL endpoints:
  - logs: `http://127.0.0.1:3000/api/public/otel/v1/logs`
  - traces: `http://127.0.0.1:3000/api/public/otel/v1/traces`
- 目标数据表: Doris `events_full`
- UI 验证路径:
  - trace detail: `/project/{projectId}/traces/{traceId}`
  - session detail: `/project/{projectId}/sessions/{sessionId}`
- 每个 prompt 必须包含唯一 `test_id`。
- 输出必须是固定 JSON，便于断言。

## Scenario Matrix

| Scenario        | Purpose                                                      | Minimum assertion                                                                      |
| --------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| ordinary-answer | 用户输入、模型输出、prompt/test_id、model/provider、duration | 数据层能按 `test_id` 查到 trace；UI 能打开 trace detail；input/output 字段按源能力解释 |
| tool-call       | 工具调用 input/output                                        | CLI 真实触发 shell/file/tool；Litefuse 能看到 tool span 或记录源限制                   |
| error           | error/status/duration                                        | CLI 触发可控失败；Litefuse 能看到 error/status 或记录源限制                            |

## Ordinary Answer Cases

| Tool        | Test id pattern                 | Command shape                                                                                                                                                              | Expected CLI output                                   |
| ----------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Codex       | `lfcli_codex_native_YYYYMMDD_N` | `CODEX_LITEFUSE_OUTPUT_BACKFILL=false codex exec --skip-git-repo-check --ephemeral --color never --output-last-message /tmp/${TEST_ID}.txt "Return exactly this JSON ..."` | `{"test_id":"...","tool":"codex","answer":"pong"}`    |
| Claude Code | `lfcli_claude_YYYYMMDD_N`       | `claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json "Return exactly this JSON ..."`                                               | JSON payload whose assistant text contains fixed JSON |
| Hermes      | `lfcli_hermes_YYYYMMDD_N`       | `hermes -z "Return exactly this JSON ..."`                                                                                                                                 | `{"test_id":"...","tool":"hermes","answer":"pong"}`   |

## Tool Call Cases

Use a read-only probe file created outside Litefuse ingestion, then ask the CLI to inspect it with its native tool/shell mechanism and return fixed JSON.

| Tool        | Probe                                                                    | Expected observability                                                                                        |
| ----------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Codex       | Ask Codex to read a local probe file or run `cat`                        | Native OTEL should show tool-related spans if emitted; if input/output remain empty, record source limitation |
| Claude Code | Ask Claude Code to run/read the probe file with tool permissions enabled | Claude Code OTEL should expose `tool_input`, `tool.output`, command/file path when enabled                    |
| Hermes      | Ask Hermes to run/read the probe file if CLI tools are enabled           | Langfuse SDK/plugin should emit a tool span, or record Hermes limitation                                      |

## Error Cases

Use a harmless non-mutating failure such as reading a missing file or running a nonexistent command, then require fixed JSON or allow non-zero exit code.

| Tool        | Failure trigger                         | Expected observability                          |
| ----------- | --------------------------------------- | ----------------------------------------------- |
| Codex       | Shell/file failure inside the turn      | Error/status span or explicit source limitation |
| Claude Code | Bash/read missing path                  | Tool error output, status, duration             |
| Hermes      | Terminal/read missing path if supported | Error/status in Langfuse span or limitation     |

## Query Contract

Primary data-layer query should use the same Doris target as the Litefuse app. TablePro remains the preferred DB tool when its saved connection points at the active app target. If TablePro and app target diverge, record the mismatch and use app `queryDoris` only as environment-diagnosis evidence.

Fields to check per trace:

| Field                     | Query evidence                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `trace_id` / `session_id` | `events_full.trace_id`, `events_full.session_id`                                    |
| user input                | `input IS NOT NULL AND LENGTH(CAST(input AS STRING)) > 0`                           |
| model output              | `output IS NOT NULL AND LENGTH(CAST(output AS STRING)) > 0`                         |
| prompt/test_id            | `CAST(input AS STRING) LIKE '%test_id%' OR CAST(output AS STRING) LIKE '%test_id%'` |
| model/provider            | `provided_model_name`, `service_name`, `scope_name`, metadata when available        |
| duration                  | `start_time`, `end_time`                                                            |
| error                     | `level`, `status_message`, OTEL status/error attrs when mapped                      |
| tool IO                   | tool span names plus `input`, `output`, `tool_call_names`                           |

## Repeatable Commands

### CLI + Doris Smoke

Use the smoke runner for repeatable real CLI execution. It does not insert simulated Litefuse data; it runs the CLI and then queries the app-target Doris `events_full` via `.env`.

```bash
bash scripts/run-local-cli-observability-smoke.sh \
  --scenario tool \
  --tools claude-code,codex,hermes \
  --run-id 20260627T071800Z \
  --doris-since-minutes 180
```

Supported scenarios:

| Scenario   | Meaning                                                           |
| ---------- | ----------------------------------------------------------------- |
| `ordinary` | Fixed JSON answer without an explicit tool request                |
| `tool`     | Safe shell/tool probe with `printf '<tool>_tool_probe_<test_id>'` |
| `error`    | Controlled missing-file command to observe failure output/status  |
| `all`      | Runs all three scenarios for selected tools                       |

Query guardrail:

- The query helper excludes `service_name = 'codex-app-server'` by default to avoid counting the currently-running Codex validation session as the CLI under test. Use `--include-agent-self` only when intentionally inspecting the agent's own Litefuse traces.
- The query helper includes `level` and `status_message` in representative rows. For error tests, first query by `test_id`, then query the returned `trace_id` directly if a source emits status rows that do not carry the prompt marker. Claude Code currently puts `Shell command failed` on `claude_code.tool.execution`, which may not match the original `test_id` search.
- Codex runs with `CODEX_LITEFUSE_OUTPUT_BACKFILL=false` in smoke tests so the primary prompt/tool/error evidence comes from native Codex OTEL.
- For ordinary Codex assistant output only, use `--codex-output-fallback` after native OTEL has been proven to omit final assistant output. This posts the real `--output-last-message` text through Litefuse public OTEL logs as `codex.assistant_output`; it does not mutate Doris.

Codex ordinary fallback example:

```bash
bash scripts/run-local-cli-observability-smoke.sh \
  --scenario ordinary \
  --tools codex \
  --run-id 20260627T153300Z \
  --doris-since-minutes 180 \
  --codex-output-fallback
```

Three-tool ordinary regression after Codex fallback changes:

```bash
bash scripts/run-local-cli-observability-smoke.sh \
  --skip-preflight \
  --scenario ordinary \
  --tools claude-code,codex,hermes \
  --run-id 20260627T154000Z \
  --doris-since-minutes 180 \
  --codex-output-fallback
```

### UI Verification

Use the UI verifier after Doris finds rows. It locates the matching observation in `events_full`, opens the real local Litefuse trace page using the authenticated Chrome session, selects the observation, checks visible text, and writes a screenshot under `/tmp`.

```bash
node scripts/verify-local-cli-observability-ui.mjs \
  --test-id lf-cli-obs-codex-tool-20260627T071800Z \
  --node-name exec_command \
  --expect codex_tool_probe_lf-cli-obs-codex-tool-20260627T071800Z \
  --json
```

Session detail verification uses the same real Doris lookup, then opens
`/project/{projectId}/sessions/{sessionId}`. The verifier also checks that the
session exists in Postgres `trace_sessions`, because the events-based session UI
still requires the session metadata row before it renders Doris observations.

```bash
node scripts/verify-local-cli-observability-ui.mjs \
  --page session \
  --test-id lf-cli-obs-codex-ordinary-20260627T154000Z \
  --node-name codex.assistant_output \
  --expect lf-cli-obs-codex-ordinary-20260627T154000Z \
  --json
```

Recommended ordinary-answer UI nodes:

| Tool | User input node | Assistant output node |
| --- | --- | --- |
| Claude Code | `claude_code.user_prompt` | `claude_code.llm_request` |
| Codex | `codex.user_prompt` | `codex.assistant_output` when fallback is enabled |
| Hermes | `Hermes turn` | `Hermes turn` or `LLM call 1` |

Recommended tool/error UI nodes:

| Tool | Tool success node | Error node / status check |
| --- | --- | --- |
| Claude Code | `Bash` | `Bash` for command input/latency, `claude_code.llm_request` for raw `tool_result`, and full-trace query for `claude_code.tool.execution ERROR` |
| Codex | `exec_command` | `exec_command`; expect `ERROR`, `Process exited with code 1`, and `codex_tool_exit_code=1` |
| Hermes | `Tool: terminal` | `Tool: terminal`; expect output payload with `exit_code=1` |

Known constraints:

- The UI verifier depends on the local Chrome profile having a valid Litefuse `localhost` session cookie.
- It does not print cookie or token values.
- It excludes `service_name = 'codex-app-server'` by default for the same reason as the Doris query helper.
- It trusts the `observation` URL parameter by default and does not click same-name nodes, because Claude Code can create multiple `claude_code.llm_request` observations with the same display name. Use `--click-node` only for manual diagnosis.
- If formatted JSON hides nested output, it switches visible `JSON` controls and checks again.
- On session pages, `--node-name` is used to select the Doris observation. It is
  not required to be visibly rendered, because the session page may show the
  observation I/O and trace link without repeating the selected observation name.
- If Chrome login state is unavailable, use the same generated URL from Doris and verify manually in a browser.
- Current TablePro `litefuse-doris` connection was repaired on 2026-06-27 by aligning the saved host with app `.env`: `10.128.9.197:9030/litefuse`. Post-fix TablePro MCP returned `COUNT(*)=1273992`, `MAX(event_ts)=2026-06-27 08:16:49.932`, and could query the real Codex ordinary trace `f095ca33620a05a651c8a50ce785a89d`.
