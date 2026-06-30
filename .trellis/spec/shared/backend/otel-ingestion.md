# OTel Ingestion

## Current Flow

OTel trace ingestion 的入口在 `web/src/pages/api/public/otel/v1/traces/index.ts`。route 完成认证、限流、body 读取、gzip 解压、JSON/protobuf 解析、SDK 版本 gate，然后调用 `OtelIngestionProcessor.publishToOtelIngestionQueue`。

核心处理器在 `packages/shared/src/server/otel/OtelIngestionProcessor.ts`：

- `publishToOtelIngestionQueue`：上传 `resourceSpans` 到对象存储并投递 `OtelIngestionQueue`。
- `processToIngestionEvents` / `processToEvent`：把 OTel spans 转为 Litefuse ingestion events。
- `resolveSpanTimestamps`、attribute extraction、trace/observation event creation 统一在 shared 内处理。

worker 消费在 `worker/src/queues/otelIngestionQueue.ts`。

## Scenario: UI-visible OTel input mapping regression

### 1. Scope / Trigger

- Trigger: 用户报告 trace、observation、session 或 table/detail UI 里
  `Input`、`Output`、metadata 显示为空或错误，而源数据来自 OTel ingestion。
- Applies to native spans such as Claude Code `claude_code.interaction`, prompt
  log conversion spans, and any storage/read projection that feeds Litefuse UI.

### 2. Signatures

- Write path:
  `OtelIngestionProcessor.processToIngestionEvents({ projectId, resourceSpans })`
  emits `create-trace` and observation events.
- Storage path: Doris `events_full.input`, `events_full.output`,
  `events_full.metadata` rows produced by the worker.
- Read/display path: trace or observation repository query -> API/tRPC response
  -> affected table/detail component.
- Claude Code native interaction input field:
  `instrumentationScope.name = "com.anthropic.claude_code.tracing"`,
  `span.name = "claude_code.interaction"`, attribute `user_prompt`.
- Claude Code source-provided output field:
  `response.model_output` when detailed tracing emits it. Do not treat
  `output_tokens`, `stop_reason`, or `gen_ai.response.finish_reasons` as output
  text.
- Claude Code tool spans:
  - `tool_name` is a source-provided display name and should be used as the tool
    observation name when present.
  - Tool input/output body is source-provided only when Claude Code emits
    `tool_input`, `tool.output` span events, or equivalent tool body fields.
  - Current Claude Code detailed tool telemetry can emit input details as
    `full_command`, `bash_command`, or `file_path`, and output details on
    `tool.output` events as `output`, `content`, or `diff`.
  - Object/array tool payloads, especially Edit/Write `diff`, must be preserved
    as structured JSON strings at ingestion-event boundaries. Doris VARIANT may
    return them as arrays/objects on read; that still means the field is present.
  - Do not synthesize tool input/output from `tool_name`, `tool_use_id`,
    `gen_ai.tool.call.id`, duration, or success flags.
- Claude Code full response bodies are log events, not stable native span
  attributes. They require `OTEL_LOG_RAW_API_BODIES` and arrive as
  `api_request_body` / `api_response_body` or fully-qualified
  `claude_code.api_request_body` / `claude_code.api_response_body` log events.
  The log record body can be only the event label
  (`claude_code.api_request_body` / `claude_code.api_response_body`); the real
  API payload is in the log attribute `body`.
  Claude Code can attach these logs to the interaction/root span id rather than
  the native `claude_code.llm_request` span id. The logs converter must create a
  synthetic child `claude_code.llm_request` observation instead of reusing the
  original span id, otherwise the direct `events_full` write can overwrite the
  root interaction row.
- Codex Desktop is no longer a supported Litefuse collection source. Do not add
  Codex hooks, Codex config, Codex CLI smoke paths, Codex output backfills, or
  Codex log converters for this workflow. If Codex native Desktop telemetry
  still reaches ingestion, drop it before storage.
- Historical Codex rows can remain in Doris. Read-path compatibility for already
  stored historical rows may stay, but it must not be treated as permission to
  collect new Codex Desktop content.

### 3. Contracts

- Processor or converter tests only prove Source -> Transform behavior. They do
  not close a UI-reported bug by themselves.
- A UI-visible OTel issue is done only after verifying
  Source -> Transform -> Store -> Retrieve -> Display for data that should show
  the fix.
- Ingestion-only fixes do not mutate historical rows. If no backfill or
  reprocess is run, verify the UI with a newly ingested sample or state clearly
  that existing rows can remain blank.
- Closeout must explicitly label UI-level verification as completed or pending.
- If raw Claude Code spans/logs do not contain assistant output text, keep
  `output` null. Never synthesize output from usage counters or finish reasons.
- If raw Claude Code tool spans/logs do not contain tool arguments or results,
  keep tool `input`/`output` null. Showing `tool_name` as the observation name
  is acceptable; using IDs or timings as tool input/output is not.
- For agent trace collection, do not treat every low-level OTel span as equally
  useful. The UI-facing trace representative must answer "what did the agent do"
  before exposing storage/auth/persistence internals.
- Codex Desktop telemetry is disabled as a source-level boundary, not a
  span-name allowlist. New Codex native spans/logs should be ignored even when
  they carry input/output or error attributes.

### 4. Validation & Error Matrix

- Processor test passes, but no storage/read/UI check runs -> code path verified;
  UI issue not closed.
- `events_full.input` contains the prompt, but the API/tRPC response returns
  null -> read projection bug.
- API/tRPC response contains the prompt, but the UI table/detail is blank ->
  frontend projection or rendering bug.
- Historical UI row stays blank after an ingestion-only fix -> expected unless
  the row is reprocessed/backfilled; do not use it as proof that the code path
  still fails without checking a fresh/reprocessed sample.
- Fresh rows from Codex Desktop appear after the integration is disabled ->
  source-level disablement failed; check active `~/.codex/config.toml`,
  `~/.codex/hooks.json`, local hooks, and ingestion drop rules.
- Historical Codex rows still appear in Doris or older UI ranges -> expected
  unless a separate data cleanup/backfill task deletes or rewrites them.
- Claude Code raw payload has `output_tokens` but no `response.model_output` or
  `api_response_body` log -> source limitation; output text cannot be populated.
- Claude Code raw tool payload has `tool_name` and `tool_use_id` but no
  `tool_input` or `tool.output` event -> source limitation; tool input/output
  cannot be populated, but the tool observation can still be named from
  `tool_name`.

### 5. Good/Base/Bad Cases

- Good: ingest or reprocess a Claude Code interaction sample, confirm
  `events_full.input` has the prompt, confirm the trace/observation API returns
  it, then confirm the affected UI view displays it.
- Good: when a Claude Code tracing span carries `response.model_output`, map it
  to trace and observation output and remove the raw attribute from metadata.
- Good: when a Claude Code tool span carries `tool_input` and/or a
  `tool.output` event, map those source-provided values to tool input/output
  and remove consumed body fields from metadata attributes.
- Good: when current Claude Code tool spans carry `full_command` or
  `file_path`, and their `tool.output` event carries `output`, `content`, or
  `diff`, map those source-provided values to tool input/output and filter the
  consumed fields from metadata attributes.
- Good: when Claude Code raw API body logs include both request and response
  records for the same export batch, merge them into one generated
  `claude_code.llm_request` child span so `input` and `output` land on the same
  `events_full` row.
- Good: when raw API body request/response records are split across export
  batches, write separate synthetic `claude_code.llm_request` rows rather than
  overwriting the root interaction or blanking a previously written side.
- Good: Codex Desktop hooks/config are absent, Codex CLI smoke/backfill scripts
  are not part of the supported local observability workflow, and unexpected
  Codex native spans/logs are dropped or ignored.
- Base: targeted processor and repository tests pass, but UI was not run; the
  task remains open with UI backtest pending.
- Base: Claude Code native span carries only `output_tokens` and `stop_reason`;
  output stays null and validation records a source-data limitation.
- Base: Claude Code native tool span carries only `tool_name`, `tool_use_id`,
  duration, and success; tool input/output stay null and validation records a
  source-data limitation.
- Bad: `otelMapping.servertest.ts` passes and the task is closed while the
  trace table/detail UI still shows blank input.
- Bad: display `output_tokens=100` or `stop_reason=end_turn` as the assistant
  output just to avoid an empty UI cell.
- Bad: display `tool_use_id=...` or `duration_ms=...` as tool input/output just
  to avoid an empty UI cell.
- Bad: re-add Codex Desktop hook/config/backfill paths after source-level
  disablement because one span name looked useful in an isolated trace.
- Bad: treat historical Codex rows as proof that new Codex ingestion is still
  enabled without checking fresh timestamps and active local config.

### 6. Tests Required

- Add a processor regression for the exact source span shape and assertion
  points for trace input/output, observation input/output, and metadata
  de-duplication.
- Add a processor regression for Claude Code tool body mapping when a source
  sample or documented fixture includes `tool_input` and `tool.output`.
- Add a read-path assertion when the change touches repository/API projection.
- For Claude Code output, first prove the source payload contains assistant text
  (`response.model_output` or `claude_code.api_response_body`). If it does not,
  record source limitation instead of claiming a mapping bug.
- For UI-reported bugs, complete an actual UI-layer backtest with a browser,
  screenshot, or in-app observation on a newly ingested/reprocessed sample.
- If the UI cannot be run in the current environment, leave the task acceptance
  unchecked and state that UI verification is pending.
- For Codex Desktop disablement, add tests that Codex log events are ignored,
  Codex native spans are dropped even with input/output or error attributes, and
  same-named spans from non-Codex sources are retained.

### 7. Wrong vs Correct

Wrong:

```text
processor regression passed -> "UI issue fixed"
```

Correct:

```text
processor regression passed -> fresh/reprocessed row written -> read API returns input -> UI table/detail shows input
```

## Agent Prompt Logs Conversion Contract

Agent user prompt logs 不是原生 spans，转换规则放在 `packages/shared/src/server/otel/CodexLogConverter.ts`。当前文件名保留历史命名，但入口只使用通用函数：

- `convertOtelLogsToPromptSpans({ projectId, resourceLogs })`

支持的日志源通过 `PromptLogHandler` 列表声明。不要继续在一个 `if` 条件里堆所有 agent 的事件形状。

当前支持：

- Claude Code：`service.name = "claude-code"` 且 `event.name = "user_prompt"`，或显式 `event.name = "claude_code.user_prompt"`，且存在 `prompt`。
- Claude Code raw API bodies：`service.name = "claude-code"` 且
  `event.name` 是 `api_request_body` / `api_response_body`
  或 `claude_code.api_request_body` / `claude_code.api_response_body`。
  这些 logs 要转换成 `claude_code.llm_request` generation spans。
- Codex Desktop logs：显式忽略。不要再把 `codex.user_prompt`、
  `codex.tool_result` 或 `codex.assistant_output` 转成 Litefuse spans。

统一输出规则：

- 输出 OTel `GENERATION` span。
- `langfuse.observation.input` 和 trace input 都来自 `prompt`。
- 当 log record 同时带有原生 `traceId` 和 `spanId` 时，转换后的 prompt span 使用原生 `traceId`，并把 `parentSpanId` 指向原生 `spanId`，让 prompt 挂回同一次 agent turn 链路。
- prompt span 自己的 `spanId` 仍使用 projectId、conversation/session id、timestamp、prompt 做稳定哈希，避免覆盖原生 span。
- 当缺少原生 trace/span 上下文时，`traceId` / `spanId` 都用 projectId、conversation.id、timestamp、prompt 做稳定哈希。
- resource attributes 只保留服务名、版本、SDK、environment 等必要字段。
- 敏感用户邮箱等 log metadata 不进入 trace metadata。
- Claude Code raw API body logs must keep the original native `traceId` but
  should not reuse the original `spanId` as the converted span id. Use a stable
  synthetic child span id and store the original span id as `parentSpanId` plus
  metadata. Request and response records for the same export batch should be
  merged before writing to `events_full`; otherwise direct row writes can
  overwrite input with output, output with input, or root interaction fields.

HTTP 入口在 `web/src/pages/api/public/otel/v1/logs/index.ts`，仍复用 OTel ingestion queue，不新增 worker 队列。

## Scenario: Agent prompt logs with native span context

### 1. Scope / Trigger

- Trigger: known agent prompt logs may arrive from inside an existing OTel span. The prompt must be visible on the same agent-turn trace, not as an isolated synthetic trace.

### 2. Signatures

- Converter entry: `convertOtelLogsToPromptSpans({ projectId, resourceLogs })`.
- Handler shape: `matches`, `spanName`, `scopeName`, `conversationId`, `modelName`, `metadataAttributes`.
- Relevant log fields: `logRecord.traceId`, `logRecord.spanId`, `attributes["event.name"]`, `attributes.prompt`, source-specific session/conversation id.
- Converted span fields: `traceId`, `spanId`, optional `parentSpanId`, `attributes[]`.

### 3. Contracts

- If both native `traceId` and `spanId` are valid, set converted `traceId` to native `traceId`, set `parentSpanId` to native `spanId`, and keep converted `spanId` as a stable synthetic prompt id.
- If either native id is missing or invalid, keep the prompt on a fully synthetic trace/span id pair.
- Always set both `langfuse.trace.input` and `langfuse.observation.input` to the prompt text.
- Each new source must add a handler with allowlisted metadata. Do not copy arbitrary log attributes.
- Hermes currently does not use this converter; it writes via its Langfuse SDK plugin. Only add a Hermes OTLP handler after capturing a real Hermes OTLP logs payload.

### 4. Validation & Error Matrix

- Codex Desktop event names such as `codex.user_prompt`, `codex.tool_result`,
  and `codex.assistant_output` -> ignore.
- Claude Code `event.name = "user_prompt"` without `service.name = "claude-code"` -> ignore.
- Missing or empty `prompt` -> ignore.
- Valid native trace/span ids -> attach to native trace.
- Missing/invalid native trace/span id -> synthetic fallback.
- Sensitive user metadata such as `user.email` -> do not copy into trace metadata.
- Unknown agent/source -> ignore until a handler exists.

### 5. Good/Base/Bad Cases

- Good: prompt log with native `traceId=47af...` and `spanId=d82a...` becomes a generation child of `d82a...` on trace `47af...`.
- Good: Claude Code `service.name=claude-code`, `event.name=user_prompt`, `prompt=...` becomes `name=claude_code.user_prompt`.
- Base: prompt log without native context still becomes a stable synthetic trace with prompt input.
- Bad: prompt log stores native ids only in metadata while writing a different synthetic `traceId`; the UI cannot connect the prompt to the agent-turn chain.
- Bad: adding Hermes support by guessing that its event is named `user_prompt`; first capture the real payload or use the existing Langfuse SDK plugin path.

### 6. Tests Required

- Assert converted prompt span inherits native `traceId`.
- Assert converted prompt span uses a synthetic `spanId`, not the native parent span id.
- Assert converted prompt span `parentSpanId` equals native `spanId`.
- Assert `processToIngestionEvents` emits trace and generation events with prompt input.
- For every new source handler, add a fixture for its exact match fields and a negative case that proves unknown logs stay ignored.

### 7. Wrong vs Correct

Wrong:

```text
claude_code.user_prompt.trace_id = synthetic(prompt)
claude_code.user_prompt.metadata.log_trace_id = native_trace
```

Correct:

```text
claude_code.user_prompt.trace_id = native_trace
claude_code.user_prompt.parent_span_id = native_span
claude_code.user_prompt.span_id = synthetic(prompt)
```

Wrong:

```typescript
if (eventName === "user_prompt") {
  // Ambiguous: converts any generic user_prompt log, including unknown sources.
}
```

Correct:

```typescript
const promptLogHandlers = [claudeCodePromptLogHandler];
```

## Scenario: Hermes Langfuse SDK plugin support

### 1. Scope / Trigger

- Trigger: Hermes sessions need to appear in Litefuse. This is an infra integration, not an OTLP logs conversion.

### 2. Signatures

- Plugin status: `hermes plugins list --plain | rg -i 'langfuse|observability'`
- SDK import check: `/Users/blank/.hermes/hermes-agent/venv/bin/python -c "from langfuse import Langfuse, propagate_attributes"`
- Required env keys in `~/.hermes/.env`: `HERMES_LANGFUSE_PUBLIC_KEY`, `HERMES_LANGFUSE_SECRET_KEY`, `HERMES_LANGFUSE_BASE_URL`
- Restart: `hermes gateway restart`
- Smoke: `hermes -z '只回复 OK'`
- Doris verification: `events_full` rows where `ARRAY_CONTAINS(tags, 'hermes')`

### 3. Contracts

- Hermes bundled `observability/langfuse` plugin is inert if the Python `langfuse` SDK is missing.
- Plugin enabled in config is necessary but not sufficient; verify import and runtime write.
- Do not store real Langfuse keys in repo docs or Trellis artifacts.
- Successful Litefuse write should produce a root `CHAIN` with `tags=["hermes","langfuse"]` and child `GENERATION` rows for LLM calls.

### 4. Validation & Error Matrix

- Plugin disabled -> no Hermes rows in Litefuse.
- SDK import fails -> hooks are inert; install into Hermes venv.
- Env keys missing or placeholders -> SDK client does not emit valid traces.
- Gateway not restarted after dependency/env fix -> old process may continue without plugin initialization.
- `~/.agents/state/hermes/*.md` exists -> only proves local session saving, not Litefuse ingestion.

### 5. Good/Base/Bad Cases

- Good: after `hermes -z '只回复 OK'`, Doris shows `trace_name="Hermes turn"` with `tags=["hermes","langfuse"]` and input/output present.
- Base: `hermes plugins list` says `langfuse` enabled, SDK import succeeds, but no new trace until a Hermes turn runs.
- Bad: treating CodeIsland hook approval or local markdown session files as evidence that Litefuse ingestion works.

### 6. Tests Required

- Local smoke command returns expected output.
- Doris query confirms `ARRAY_CONTAINS(tags, 'hermes')`.
- Query the latest Hermes trace detail and confirm at least root chain and one generation have input/output.

### 7. Wrong vs Correct

Wrong:

```text
hermes plugins list says langfuse enabled -> support works
```

Correct:

```text
SDK import succeeds -> gateway restarted -> smoke turn runs -> Doris has tags ["hermes","langfuse"]
```

## Boundary Rules

- HTTP route 只处理协议解析和错误响应，不放复杂转换。
- shared converter 接收普通 JS 对象，兼容 OTLP JSON 和 protobuf `toObject` 输出。
- 转换结果必须是 `OtelIngestionProcessor` 已支持的 `resourceSpans` 形状。
- 不要绕过 OTel ingestion processor 直接写 Doris，除非先补独立设计和回滚方案。

## Tests Required

转换类改动至少验证：

- `converted` 数量。
- 输出 `resourceSpans` 能被 `processToIngestionEvents` 消费。
- trace/generation input 等于 prompt。
- 有原生 Claude Code trace/span 上下文时，prompt generation 继承原生 traceId 且 parent observation 指向原生 spanId。
- 非目标 event 不转换。
- 敏感字段不进入 metadata。

参考测试：`web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`。
