# OTel Ingestion

## Current Flow

OTel trace ingestion 的入口在 `web/src/pages/api/public/otel/v1/traces/index.ts`。route 完成认证、限流、body 读取、gzip 解压、JSON/protobuf 解析、SDK 版本 gate，然后调用 `OtelIngestionProcessor.publishToOtelIngestionQueue`。

核心处理器在 `packages/shared/src/server/otel/OtelIngestionProcessor.ts`：

- `publishToOtelIngestionQueue`：上传 `resourceSpans` 到对象存储并投递 `OtelIngestionQueue`。
- `processToIngestionEvents` / `processToEvent`：把 OTel spans 转为 Litefuse ingestion events。
- `resolveSpanTimestamps`、attribute extraction、trace/observation event creation 统一在 shared 内处理。

worker 消费在 `worker/src/queues/otelIngestionQueue.ts`。

## Codex Logs Conversion Contract

Codex user prompt logs 不是原生 spans，转换规则放在 `packages/shared/src/server/otel/CodexLogConverter.ts`：

- 只转换 `event.name = "codex.user_prompt"` 且存在 `prompt` 的 log record。
- 输出 synthetic OTel `GENERATION` span。
- `langfuse.observation.input` 和 trace input 都来自 `prompt`。
- `traceId` / `spanId` 用 projectId、conversation.id、timestamp、prompt 做稳定哈希。
- resource attributes 只保留服务名、版本、SDK、environment 等必要字段。
- 敏感用户邮箱等 log metadata 不进入 trace metadata。

HTTP 入口在 `web/src/pages/api/public/otel/v1/logs/index.ts`，仍复用 OTel ingestion queue，不新增 worker 队列。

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
- 非目标 event 不转换。
- 敏感字段不进入 metadata。

参考测试：`web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`。
