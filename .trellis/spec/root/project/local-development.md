# Local Development And Deployment Modes

Litefuse 有两种本地运行模式，不能混用 web/worker 进程。

## Mode 1: Full Docker Self-Host

适合验证发布镜像和自托管 compose：

```bash
docker compose up
```

这个模式会启动：

- `litefuse-web`：镜像 `litefuse/litefuse-web:26.0.1`，占用 `3000`。
- `litefuse-worker`：镜像 `litefuse/litefuse-worker:26.0.1`，占用本地 `3030`。
- Postgres、Redis、MinIO、Doris FE/BE。

限制：Docker 镜像不会包含本地源码改动，不能用来验证刚改的 TypeScript 文件。

## Mode 2: Local Source Development

适合开发、测试和验证本地代码改动：

```bash
pnpm install
cp .env.dev.example .env
pnpm run dev
```

当前默认依赖不再跑本地 Docker 容器，而是连接 Rush 虚拟机
`10.128.9.197` 上的 Postgres、Redis、MinIO、Doris。`web` 和 `worker`
必须由本机 pnpm 进程启动：

```bash
pnpm run dev:web
pnpm run dev:worker
```

或直接：

```bash
pnpm run dev
```

`.env` 中的本地开发连接应指向：

- Postgres：`10.128.9.197:5432`，`DATABASE_URL` / `DIRECT_URL`。
- Redis：`10.128.9.197:6379`，`REDIS_HOST` / `REDIS_PORT` / `REDIS_AUTH`。
- MinIO：`http://10.128.9.197:9000`，所有 `LITEFUSE_S3_*_ENDPOINT`。
- Doris：`http://10.128.9.197:8040`，`DORIS_FE_HTTP_URL`。

Rush 运维入口：

```bash
ssh -p 9999 root@10.128.9.197
ssh -p 9999 root@10.128.9.197 '/opt/litefuse-dev-infra/start.sh'
```

该环境没有可用 `systemd`，`/etc/supervisor/conf.d` 只读；Postgres、Redis、
MinIO 由 `/opt/litefuse-dev-infra/start.sh` 用 `nohup` 进程拉起。本地
Postgres、Redis、MinIO、Doris 容器默认保持停止状态，只有显式要切回本地依赖
时才运行 `pnpm run infra:dev:up`。

## Why Not Run Docker Web/Worker During Local Dev

本地源码开发时不要同时运行 `docker-compose.yml` 里的 `litefuse-web` / `litefuse-worker`：

- 端口冲突：Docker web 占 `3000`，本地 `pnpm run dev:web` 也占 `3000`。
- 代码不一致：Docker web/worker 使用发布镜像，不读取当前 checkout 的未提交改动。
- 环境不同：dev compose 已经针对 host 进程调整 Doris stream load 到 `http://localhost:8040`；完整 compose 内部服务走容器网络。

## Switching Modes

从完整 Docker 切到本地源码开发：

```bash
docker compose down
ssh -p 9999 root@10.128.9.197 '/opt/litefuse-dev-infra/start.sh'
pnpm run dev
```

从默认 Rush 依赖切回本地 Docker 依赖：

```bash
pnpm run infra:dev:up
```

从本地源码开发切到完整 Docker 自托管：

```bash
pnpm run infra:dev:down
docker compose up
```

需要重置本地数据库和示例数据时使用：

```bash
pnpm run dx
```

`pnpm run dx` 会重置数据库和容器数据，只在确认可以清空本地数据时使用。
