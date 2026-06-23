# Litefuse Local Deployment Guide

本文档说明本仓库在本机的两种运行方式，以及为什么本地源码启动时不能同时使用 Docker 中的 web 和 worker 进程。

## 方式一：完整 Docker 自托管

用于验证发布镜像或模拟自托管部署：

```bash
docker compose up
```

该命令会启动 `docker-compose.yml` 中的完整服务：

- `litefuse-web`：发布镜像，监听 `http://localhost:3000`
- `litefuse-worker`：发布镜像，监听本地 `3030`
- `postgres`
- `redis`
- `minio`
- `doris_fe`
- `doris_be`

注意：这种方式不会读取当前 checkout 的本地 TypeScript 改动。

## 方式二：本地源码开发

用于开发、调试和验证当前本地代码：

```bash
pnpm install
cp .env.dev.example .env
pnpm run infra:dev:up
pnpm --filter @langfuse/shared run db:deploy
pnpm --filter @langfuse/shared run doris:up
pnpm run db:seed:examples
pnpm --filter worker run build
pnpm run dev
```

`pnpm run infra:dev:up` 使用 `docker-compose.dev.yml`，只启动基础依赖：Postgres、Redis、MinIO、Doris FE/BE。web 和 worker 由本机 pnpm 进程启动。

`pnpm --filter worker run build` 会生成 `worker/dist/features/tokenisation/usage.js`。首次启动或清理过 `worker/dist` 后如果跳过这一步，worker dev 进程可能会反复输出 `Cannot find module '../../../dist/features/tokenisation/usage.js'`，OTel 入库仍可能降级成功，但本地运行状态不干净。

`pnpm --filter @langfuse/shared run doris:up` 需要本机可用 `mysql` 客户端。如果本机没有 mysql 客户端，可以安装 MySQL/MariaDB client，或在 Doris FE 容器内用 mysql 客户端执行 `packages/shared/doris/migrations/*.up.sql`，并写入 `schema_migrations`。

也可以分开启动：

```bash
pnpm run dev:web
pnpm run dev:worker
```

访问：

- Web：`http://localhost:3000`
- MinIO：`http://localhost:9090`
- Doris FE：`http://localhost:8030`

## 回答：本地启动时是否不能使用 Docker 中的 web 和 worker

是。要验证本地源码时，不应该使用 `docker-compose.yml` 里的 `litefuse-web` 和 `litefuse-worker`。

原因：

| 问题 | 说明 |
| --- | --- |
| 端口冲突 | Docker web 和本地 `pnpm run dev:web` 都会占用 `3000`。 |
| 代码不一致 | Docker web/worker 使用发布镜像，不包含当前工作区未提交代码。 |
| 网络不同 | `docker-compose.dev.yml` 专门为 host 上的 web/worker 配置依赖端口，例如 Doris stream load 走 `localhost:8040`。 |

正确模式是：Docker 只跑依赖服务，本机 pnpm 跑 web/worker。

## 模式切换

从完整 Docker 切到本地源码开发：

```bash
docker compose down
pnpm run infra:dev:up
pnpm run dev
```

从本地源码开发切到完整 Docker：

```bash
pnpm run infra:dev:down
docker compose up
```

如果需要清空并重建本地开发环境：

```bash
pnpm run dx
```

`pnpm run dx` 会重置数据库和容器数据，只在确认可以清空本地数据时使用。
