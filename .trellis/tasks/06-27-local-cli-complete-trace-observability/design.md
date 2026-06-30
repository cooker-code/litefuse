# Validate complete local CLI trace observability - Design

## Scope

本任务不是先修单点空字段，而是先建立完整基线：三种 CLI 的真实执行从 source 进入 Litefuse 后，在 `events_full`、repository/service 和 UI 中能看到哪些可追踪指标。

## Data Flow

```text
CLI command
  -> local tool config / provider / proxy / OTEL or SDK exporter
  -> Litefuse public ingestion endpoint
  -> OTel queue / Langfuse ingestion path
  -> converter / processor
  -> Doris events_full
  -> repository / tRPC / UI service
  -> Litefuse trace detail / session UI
```

## Tool Paths

| Tool | Preferred source path | Fallback / limitation handling |
| --- | --- | --- |
| Codex | Native OTEL logs/traces from Codex exporter | If native OTEL lacks assistant output or tool body, record raw payload evidence before considering hook/transcript fallback. |
| Claude Code | Claude Code OTEL spans/logs including prompt logs and raw API body logs when enabled | If source only exposes token counts, keep output null and record source limitation. |
| Hermes | Existing Hermes Langfuse SDK/plugin path unless real Hermes OTLP payload is captured | Add OTLP handling only after capturing real Hermes OTLP shape. |

## Test Matrix

| Scenario | Purpose | Minimal assertion |
| --- | --- | --- |
| Ordinary answer | Verify turn user input, assistant output, prompt/test_id, model/provider, latency | trace/detail UI shows input and output; TablePro query shows non-empty input/output and test_id |
| Tool call | Verify tool input/output observability | tool observation exists with source-provided input/output, or source limitation recorded |
| Error / failure | Verify status/error/duration observability | error/status field or failure observation visible in data/UI, or source limitation recorded |

## Evidence Contract

Each sample records:

- `test_id`
- CLI command and exit code
- tool version and provider/model
- local environment checks, including proxy and exporter config
- TablePro query result from `events_full`
- trace URL and UI evidence
- field matrix: `input`, `output`, `prompt/test_id`, `model/provider`, `duration`, `error/status`, `tool input`, `tool output`

## Boundaries

- TablePro is the database verification path. Shell/Node/Python DB scripts are not used for primary validation in this task.
- UI validation is required for final acceptance. Data-layer green results alone do not close the task.
- Codex hook/transcript output is explicitly a fallback source. The baseline must first prove what Codex native OTEL includes or omits.
- Existing dirty worktree changes are treated as current state and must not be reverted.

## Rollback

- Planning/report artifacts can be edited in place.
- Test scripts may be updated only after baseline proves a gap; those edits must have before/after reports.
- Any ingestion logic change must include targeted regression tests and a fresh real CLI sample.

## 2026-06-27 Codex Output Decision

基线结论：

- Codex 原生 OTEL `codex.user_prompt` 能提供用户输入、模型、环境、版本和 native trace/span 上下文。
- Codex 原生 OTEL `codex.tool_result` 能提供工具 input/output；非零 shell 退出码可从真实 output 中解析为 error/status。
- 当前环境的 Codex 普通问答原生 OTEL 没有提供 assistant final output 字段。`events_full` 中 `codex.user_prompt`、`model_client.stream_responses_websocket`、`run_sampling_request` 等 generation rows 均无 output。
- Codex CLI 的真实最终回答可由 `codex exec --output-last-message` 取得，但这不是原生 OTEL payload。

设计选择：

- 不用 hook 打补丁作为默认方案。
- 不直接 `UPDATE events_full`，避免伪造或篡改 ingestion 结果。
- 增加一个显式 opt-in fallback：测试 runner 只有传入 `--codex-output-fallback` 时，才把真实 `--output-last-message` 通过 Litefuse public OTEL logs endpoint 发送为 `codex.assistant_output`。
- `codex.assistant_output` 必须挂在同一个 native trace 下，parent 指向原生 `codex.user_prompt` observation，并写入 `codex_output_fallback=true`、`codex_output_source=output_last_message`、`codex_prompt_observation_id` 元数据。
- UI 中保持原生 `codex.user_prompt` 的 output 为 undefined，用单独 fallback 节点承载 assistant output，避免把 source limitation 伪装成 Codex 原生 OTEL 能力。

## 2026-06-27 TablePro/App Target Evidence

TablePro 工具可用，`litefuse-doris` 已连接。早期基线发现它指向旧数据面：

- 修复前 TablePro `litefuse-doris`: `COUNT(*)=566`，`MAX(event_ts)=2026-06-25 05:43:06.920000`。
- App `.env` target: `10.128.9.197:9030/litefuse`。

修复方式：

- 退出运行中的 TablePro.app，避免它把旧运行态连接写回磁盘。
- 备份 `~/Library/Application Support/TablePro/connections.json` 到
  `connections.json.backup.20260627161421`。
- 将连接 `1DEFF15B-276F-4141-95FA-A34BF47C562F` 的 host 从
  `dx-pipe-doris-fe-test.zhenguanyu.com` 改为 `10.128.9.197`。
- 重新启动 TablePro.app 后，TablePro MCP `connect` 返回 server version
  `5.7.99`，`events_full` 查询返回 `COUNT(*)=1273992`，
  `MAX(event_ts)=2026-06-27 08:16:49.932`。

后续数据库验证可以重新优先使用 TablePro MCP 保存连接。最终 UI 验证仍以浏览器打开 Litefuse trace/session detail 为准。
