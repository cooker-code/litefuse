# Fix Codex turn input output observability - Design

## Diagnostic Flow

```text
Codex command
  -> local OTEL exporter config and running process
  -> Litefuse /api/public/otel/v1/logs or /traces
  -> convertOtelLogsToPromptSpans / OtelIngestionProcessor
  -> events_full input/output/metadata
  -> traces/sessions repository and services
  -> UI or equivalent display check
```

## Decision Rules

- API 没有收到：优先修环境、endpoint、auth、proxy、进程重启。
- API 收到但 processor 输出为空：修 converter/processor，并加 fixture test。
- `events_full` 有值但读取层空：修 repository/service 代表行选择。
- 读取层有值但 UI 空：修 frontend projection/rendering，并做 UI backtest。
- 源 payload 不含 output：记录源限制，不造假。

## Likely Code Areas

- `packages/shared/src/server/otel/CodexLogConverter.ts`
- `packages/shared/src/server/otel/OtelIngestionProcessor.ts`
- `packages/shared/src/server/repositories/events.ts`
- `packages/shared/src/server/repositories/traces.ts`
- `packages/shared/src/server/services/traces-ui-table-service.ts`
- `packages/shared/src/server/services/sessions-ui-table-events-service.ts`
- `web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`
- `web/src/__tests__/server/api/otel/otelMapping.servertest.ts`
- `web/src/__tests__/server/traces-ui-table.servertest.ts`
- `web/src/__tests__/server/sessions-ui-table.servertest.ts`

## Compatibility

- 保持 Claude Code prompt-log conversion 兼容。
- 保持 root trace identity 字段从 root-preferred row 读取；只在 trace-level input/output 和 fallback name 上优先语义 agent rows。
- 不改变 Hermes Langfuse plugin 路径。
