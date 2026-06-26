# Shared Backend Spec

`packages/shared` 是跨 `web` 和 `worker` 的服务端合约层。改数据库、队列、OTel、对象存储、公共类型或 server exports 时先读本目录。

## Pre-Development Checklist

- 确认改动是否会被 `web` 和 `worker` 同时消费。
- server-only 模块不要从 `src/index.ts` 暴露给前端安全入口。
- schema、queue、OTel 和存储合约要写测试，不能只靠调用方测试。
- 导出新 server 工具时从 `packages/shared/src/server/index.ts` 或相关 barrel 导出。

## Specs

| 文件 | 使用场景 |
| --- | --- |
| [contracts-and-storage.md](./contracts-and-storage.md) | 队列、数据库、对象存储、导出边界 |
| [otel-ingestion.md](./otel-ingestion.md) | OTel spans/logs 转换和 ingestion processor |

## Quality Check

- `pnpm --filter @langfuse/shared run lint`
- `pnpm --filter @langfuse/shared run typecheck`
- schema 变更：`pnpm run db:generate`
- OTel 转换：同步跑一个 web server test 和一个 worker ingestion test。
