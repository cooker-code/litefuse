# OTel Ingestion

## Current Flow

OTel trace ingestion 的入口在 `web/src/pages/api/public/otel/v1/traces/index.ts`。route 完成认证、限流、body 读取、gzip 解压、JSON/protobuf 解析、SDK 版本 gate，然后调用 `OtelIngestionProcessor.publishToOtelIngestionQueue`。

核心处理器在 `packages/shared/src/server/otel/OtelIngestionProcessor.ts`：

- `publishToOtelIngestionQueue`：上传 `resourceSpans` 到对象存储并投递 `OtelIngestionQueue`。
- `processToIngestionEvents` / `processToEvent`：把 OTel spans 转为 Litefuse ingestion events。
- `resolveSpanTimestamps`、attribute extraction、trace/observation event creation 统一在 shared 内处理。

worker 消费在 `worker/src/queues/otelIngestionQueue.ts`。

## Agent Prompt Logs Conversion Contract

Agent user prompt logs 不是原生 spans，转换规则放在 `packages/shared/src/server/otel/CodexLogConverter.ts`。当前文件名保留历史命名，但入口应优先使用通用函数：

- `convertOtelLogsToPromptSpans({ projectId, resourceLogs })`
- `convertOtelLogsToCodexPromptSpans(...)` 只作为兼容别名保留。

支持的日志源通过 `PromptLogHandler` 列表声明。不要继续在一个 `if` 条件里堆所有 agent 的事件形状。

当前支持：

- Codex：`event.name = "codex.user_prompt"` 且存在 `prompt`。
- Claude Code：`service.name = "claude-code"` 且 `event.name = "user_prompt"`，或显式 `event.name = "claude_code.user_prompt"`，且存在 `prompt`。

统一输出规则：

- 输出 OTel `GENERATION` span。
- `langfuse.observation.input` 和 trace input 都来自 `prompt`。
- 当 log record 同时带有原生 `traceId` 和 `spanId` 时，转换后的 prompt span 使用原生 `traceId`，并把 `parentSpanId` 指向原生 `spanId`，让 prompt 挂回同一次 agent turn 链路。
- prompt span 自己的 `spanId` 仍使用 projectId、conversation/session id、timestamp、prompt 做稳定哈希，避免覆盖原生 span。
- 当缺少原生 trace/span 上下文时，`traceId` / `spanId` 都用 projectId、conversation.id、timestamp、prompt 做稳定哈希。
- resource attributes 只保留服务名、版本、SDK、environment 等必要字段。
- 敏感用户邮箱等 log metadata 不进入 trace metadata。

HTTP 入口在 `web/src/pages/api/public/otel/v1/logs/index.ts`，仍复用 OTel ingestion queue，不新增 worker 队列。

## Scenario: Agent prompt logs with native span context

### 1. Scope / Trigger

- Trigger: known agent prompt logs may arrive from inside an existing OTel span. The prompt must be visible on the same agent-turn trace, not as an isolated synthetic trace.

### 2. Signatures

- Converter entry: `convertOtelLogsToPromptSpans({ projectId, resourceLogs })`.
- Compatibility entry: `convertOtelLogsToCodexPromptSpans({ projectId, resourceLogs })`.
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

- `event.name != "codex.user_prompt"` -> ignore.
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
codex.user_prompt.trace_id = synthetic(prompt)
codex.user_prompt.metadata.codex_log_trace_id = native_trace
```

Correct:

```text
codex.user_prompt.trace_id = native_trace
codex.user_prompt.parent_span_id = native_span
codex.user_prompt.span_id = synthetic(prompt)
```

Wrong:

```typescript
if (eventName === "codex.user_prompt" || eventName === "user_prompt") {
  // Ambiguous: converts any generic user_prompt log, including unknown sources.
}
```

Correct:

```typescript
const promptLogHandlers = [codexPromptLogHandler, claudeCodePromptLogHandler];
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
- 有原生 Codex trace/span 上下文时，prompt generation 继承原生 traceId 且 parent observation 指向原生 spanId。
- 非目标 event 不转换。
- 敏感字段不进入 metadata。

参考测试：`web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`。
