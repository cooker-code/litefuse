# Contracts And Storage

## Queue Contracts

`packages/shared/src/server/queues.ts` 是 queue payload 的所有权边界。新增或修改队列字段必须：

- 用 zod schema 描述字段。
- 保持滚动部署兼容，必要时先用 optional 字段。
- 同步更新 producer 和 worker consumer。
- 补 producer/consumer 任一侧的目标测试。

反例：在 `worker/src/queues/*.ts` 里直接读取未声明字段，然后依赖运行时对象恰好存在。

## Database And Analytics Storage

Postgres schema 在 `packages/shared/prisma/**`；ClickHouse/Doris 相关脚本和查询在 `packages/shared/clickhouse/**`、`packages/shared/doris/**` 和 server repositories 中。

规则：

- Prisma schema 变化要补 migration 并运行 `pnpm run db:generate`。
- Doris / ClickHouse 查询变化要验证写入和读取两端。
- 事件表相关改动要确认 `events_full` 写入、trace/observation 查询和 UI 展示路径。

## Object Storage

事件对象上传通过 `getS3EventStorageClient`。OTel ingestion 会先把 batch 写入 S3/MinIO，再通过队列让 worker 消费。

本地开发时 `.env` 中的 MinIO endpoint 面向 host 进程，通常是 `http://localhost:9090`。完整 Docker compose 内部服务使用容器网络 endpoint。

## Server Exports

可被 `web` / `worker` 服务端导入的模块从 `@langfuse/shared/src/server` 暴露。新增导出要检查：

- 是否只用于服务端。
- 是否带入了 Node-only dependency。
- 是否会被前端 bundle 意外引用。
