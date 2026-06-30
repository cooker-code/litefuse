# Validate Claude Code and Hermes Litefuse ingestion - Design

## Claude Code Path

```text
claude -p smoke
  -> Claude Code OTEL logs/spans
  -> Litefuse OTEL API
  -> convertOtelLogsToPromptSpans / OtelIngestionProcessor
  -> events_full
  -> trace/session read path
```

验证重点：

- `user_prompt` 到 input。
- `response.model_output` 或 raw API response body 到 output。
- tool input/output 只来自源提供字段。

## Hermes Path

```text
hermes -z smoke
  -> Hermes Langfuse SDK plugin
  -> Litefuse ingestion
  -> events_full
  -> trace/session read path
```

验证重点：

- plugin enabled。
- SDK import 成功。
- Langfuse env key/base URL 存在但不泄漏。
- gateway 已重启。
- smoke 后 Doris 有 `hermes` / `langfuse` tags 或等价 trace metadata。

## Source Limitation Rule

如果源 payload 没有 assistant text 或工具 body，Litefuse 字段保持 null 是正确行为。报告必须写清楚缺的是源字段还是映射/读取问题。
