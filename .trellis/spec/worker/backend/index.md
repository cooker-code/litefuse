# Worker Backend Spec

`worker` 包负责 BullMQ 消费者、后台任务、异步处理和运维脚本。改队列处理器、worker 启动逻辑、后台迁移或 ingestion 消费路径时先读本目录。

## Pre-Development Checklist

- 队列 payload 或 queue name 变化先改 `packages/shared/src/server/queues.ts`。
- 处理器放在 `worker/src/queues/**`，注册和 env gating 查 `worker/src/app.ts` 与 `worker/src/queues/workerManager.ts`。
- 处理器应尽量幂等，日志和指标沿用现有 `record*` / `traceException` 模式。
- 测试放 `worker/src/__tests__/**` 或 `worker/src/queues/__tests__/**`。

## Specs

| 文件 | 使用场景 |
| --- | --- |
| [queues.md](./queues.md) | BullMQ 队列、OTel ingestion consumer、payload 边界 |

## Quality Check

- `pnpm --filter worker run lint`
- `pnpm --filter worker run test -- <file-or-pattern>`
- 跨 shared queue 合约：同步跑 shared lint 和一个 web 目标检查。
