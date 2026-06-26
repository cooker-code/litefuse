# Monorepo Workflow

## Package Boundaries

Litefuse 是 pnpm/turbo monorepo。根目录只放全局脚本、部署编排和共享规则；业务实现按包归属：

- `web/`：Next.js 15 应用、UI、tRPC、Pages Router API、公共 REST API。
- `worker/`：Express + BullMQ 后台消费者、异步处理器、运行时任务。
- `packages/shared/`：共享领域类型、数据库、队列合约、存储、OTel 处理器、服务端工具。
- `generated/`：生成产物，不能手改。
- `fern/`：公共 API 定义源，公共 API 合约变化时需要同步。

依赖方向只能是：

- `web` -> `@langfuse/shared`
- `worker` -> `@langfuse/shared`
- `@langfuse/shared` 不能 import `web` 或 `worker`

## Trellis Traceability Gate

所有项目改动必须先绑定 Trellis task，再编辑文件。范围包括代码、测试、文档、spec、配置、迁移、生成产物更新和流程规则调整。

- 只读调查可以先做，用来判断边界；一旦要写文件，必须先创建或选择对应的 `.trellis/tasks/<task>/`。
- task 中要保留需求、设计或实现说明、验证证据和遗留风险，便于之后审计和复盘。
- 当前 task 如果和改动不匹配或范围过大，应新建更聚焦的 Trellis task，不能把改动塞进无关 task。
- commit 和 PR 描述必须引用 Trellis task，并列出实际执行过的验证命令。

## Change Routing

| 改动类型 | 主要位置 | 必读 spec |
| --- | --- | --- |
| 公共 API route | `web/src/pages/api/public/**` | `web/backend/public-api.md` |
| 前端 UI | `web/src/features/**`, `web/src/components/**` | `web/frontend/index.md` |
| 队列 payload / queue name | `packages/shared/src/server/queues.ts` | `shared/backend/contracts-and-storage.md`, `worker/backend/queues.md` |
| OTel ingestion | `web/src/pages/api/public/otel/**`, `packages/shared/src/server/otel/**`, `worker/src/queues/otelIngestionQueue.ts` | `shared/backend/otel-ingestion.md` |
| Prisma / Doris schema | `packages/shared/prisma/**`, `packages/shared/clickhouse/**`, `packages/shared/doris/**` | `shared/backend/contracts-and-storage.md` |

## Verification Matrix

沿用根目录 `AGENTS.md` 的最低矩阵：

- `web/**` only：`pnpm --filter web run lint` + 目标 web 测试。
- `worker/**` only：`pnpm --filter worker run lint` + 目标 worker 测试。
- `packages/shared/**` 非 schema：`pnpm --filter @langfuse/shared run lint` + 至少一个 web 目标检查 + 一个 worker 目标检查。
- schema 或公共 API 合约：补生成/迁移/Fern，并运行目标 server API 测试。
- 跨包重构：`pnpm run lint` + `pnpm run typecheck` + 受影响包目标测试。

## Git And Remote Policy

本地开发默认在 `main` 派生工作分支，提交信息使用 Conventional Commits，例如 `feat(otel): add codex prompt log ingestion`。

本仓库当前 fork 远端策略：

- `origin` 指向个人 fork：`https://github.com/cooker-code/litefuse.git`
- `upstream` 指向原项目：`https://github.com/litefuse/litefuse.git`
- 需要同步上游时先 `git fetch upstream`，再明确选择 rebase 或 merge；不要用破坏性 git 命令清理用户改动。

## Generated And Local-Only Paths

不要手改或提交生成/构建产物：

- `generated/*`
- `web/.next/*`
- `web/.next-check/*`
- `*/dist/*`
- `packages/shared/prisma/generated/*`

`.env*` 保持本地，不提交真实密钥；只维护 `.env*.example`。
