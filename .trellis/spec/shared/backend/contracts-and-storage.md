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

## Scenario: Doris Date And DateTime Write Formats

### 1. Scope / Trigger

- Trigger: 写入 Doris `Date` / `DateTime(3)` 字段，尤其是 `events_full`、`traces`、`observations`、`scores` 的分区日期和时间列。

### 2. Signatures

- Formatting entrypoint: `formatDataForDoris(records, tableName)` in `packages/shared/src/server/doris/client.ts`.
- Writer entrypoint: `DorisWriter.writeToDoris({ table, records })` in `worker/src/services/DorisWriter/index.ts`.
- Storage schema examples:
  - `events_full.start_time_date Date NOT NULL`
  - `events_full.start_time DateTime(3)`
  - `events_full.event_ts DateTime(3) NOT NULL`

### 3. Contracts

- Doris `Date` fields must be written as `YYYY-MM-DD`.
- Doris `DateTime(3)` fields must be written as `YYYY-MM-DD HH:mm:ss.SSS` in UTC.
- Do not send ISO `T...Z` strings to Doris stream load for these fields.
- Host-run web/worker with remote Doris must set `NO_PROXY/no_proxy` for local services and the Doris host when `HTTP_PROXY/HTTPS_PROXY` exists.

### 4. Validation & Error Matrix

- `Date` receives `2026-06-25T07:09:24.212Z` -> stream load filters the row and reports the Date column as null.
- `DateTime(3)` receives `2026-06-25T07:11:57.304Z` -> non-null columns such as `event_ts` may be reported as null.
- Doris HTTP stream load through a proxy -> worker retries with request timeouts even when FE query port works.

### 5. Good/Base/Bad Cases

- Good: `start_time_date = "2026-06-25"`, `event_ts = "2026-06-25 07:13:10.617"`.
- Base: `formatDataForDoris([{ start_time: "2026-06-25T07:13:09.695Z" }], "events_full")` derives `start_time_date = "2026-06-25"`.
- Bad: `start_time_date = "2026-06-25T07:13:09.695Z"` or `event_ts = "2026-06-25T07:13:10.617Z"`.

### 6. Tests Required

- Unit test `formatDataForDoris` for each Doris table mapping touched.
- Assert Date fields are `YYYY-MM-DD`.
- Assert DateTime fields are `YYYY-MM-DD HH:mm:ss.SSS`.
- For ingestion changes, run one live write/read smoke against `events_full` when local Doris is available.

### 7. Wrong vs Correct

Wrong:

```ts
record.start_time_date = new Date(startTime).toISOString();
record.event_ts = new Date(eventTs).toISOString();
```

Correct:

```ts
record.start_time_date = new Date(startTime).toISOString().slice(0, 10);
record.event_ts = new Date(eventTs).toISOString().replace("T", " ").replace("Z", "");
```

## Object Storage

事件对象上传通过 `getS3EventStorageClient`。OTel ingestion 会先把 batch 写入 S3/MinIO，再通过队列让 worker 消费。

本地开发时 `.env` 中的 MinIO endpoint 面向 host 进程，通常是 `http://localhost:9090`。完整 Docker compose 内部服务使用容器网络 endpoint。

## Server Exports

可被 `web` / `worker` 服务端导入的模块从 `@langfuse/shared/src/server` 暴露。新增导出要检查：

- 是否只用于服务端。
- 是否带入了 Node-only dependency。
- 是否会被前端 bundle 意外引用。
