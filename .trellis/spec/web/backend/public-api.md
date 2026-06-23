# Public API Routes

## Entry Pattern

公共 API route 放在 `web/src/pages/api/public/**`，Pages Router 是当前主模式。新 route 应优先使用：

- `web/src/features/public-api/server/withMiddlewares.ts`
- `web/src/features/public-api/server/createAuthedProjectAPIRoute.ts`
- `zod/v4` schema 作为 query/response 占位或真实合约

示例入口：

- `web/src/pages/api/public/otel/v1/traces/index.ts`
- `web/src/pages/api/public/otel/v1/logs/index.ts`

## Binary OTLP Requests

OTLP protobuf 或 gzip 请求必须：

1. 设置 `export const config = { api: { bodyParser: false } }`。
2. 从 `req` stream 读取 `Buffer`。
3. 根据 `content-encoding` 解 gzip。
4. 根据 `content-type` 区分 `application/json` 和 `application/x-protobuf`。
5. 解析失败返回 `400`，并用 `logger.error` 记录原因。

不要让 Next 默认 body parser 处理 OTLP protobuf；它会破坏原始二进制 body。

## Auth, Rate Limit, And Project Marking

公共项目级 API 使用 `createAuthedProjectAPIRoute`，从 `auth.scope` 取：

- `projectId`
- `publicKey`
- `orgId`

OTel ingestion route 要调用 `markProjectAsOtelUser(auth.scope.projectId)`，并使用 `rateLimitResource: "ingestion"`。

## Contract Ownership

Route 负责 HTTP 边界和协议解析；跨包可复用转换逻辑放到 `packages/shared`。例如 Codex OTLP logs：

- `web/src/pages/api/public/otel/v1/logs/index.ts`：读取、解压、解析 logs 请求。
- `packages/shared/src/server/otel/CodexLogConverter.ts`：把 `codex.user_prompt` log 转成 synthetic OTel spans。
- `packages/shared/src/server/otel/OtelIngestionProcessor.ts`：发布到 OTel ingestion queue。

不要把复杂转换逻辑堆在 API route 文件里，否则 worker 和测试无法复用。

## Tests

公共 API 的转换或处理逻辑要有 server test。对于 OTel logs 这类跨层逻辑，至少验证：

- JSON/protobuf 解析入口能拒绝错误 content type。
- 转换函数输出能被 `OtelIngestionProcessor.processToIngestionEvents` 接收。
- 敏感字段不会进入 trace metadata。

参考：`web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts`。
