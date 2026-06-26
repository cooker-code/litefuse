# Litefuse Project Spec

本目录记录仓库级规则：包边界、本地启动、部署模式、Trellis/Git 提交流程。做跨包改动、运行环境改动、发布/部署文档改动时，先读这里。

## Pre-Development Checklist

- 先读根目录 `AGENTS.md`，再读受影响包的 `AGENTS.md`。
- 用 `git status --short --branch` 确认当前分支和本地脏改动，不能覆盖无关改动。
- 跨 `web`、`worker`、`packages/shared` 的改动必须先画清数据流和合约归属。
- 公共 API、队列、数据库、对象存储、环境变量改动要同步更新对应 spec 和验证命令。

## Specs

| 文件 | 使用场景 |
| --- | --- |
| [monorepo-workflow.md](./monorepo-workflow.md) | 包边界、依赖方向、提交和验证矩阵 |
| [local-development.md](./local-development.md) | 本地源码启动、Docker 依赖服务、部署模式切换 |

## Quality Check

- `pnpm run lint`：跨包或根级规则改动。
- `pnpm run typecheck` / `pnpm tc`：跨包 TypeScript 合约改动。
- `pnpm run build:check`：需要确认 Next.js 构建时使用，不影响正在运行的 dev server。
- 运行模板残留检查：Trellis spec 不能留下默认待补全文案。
