# Web Backend Spec

`web` 包同时承载 Next.js UI 和服务端 API。修改 `web/src/pages/api/**`、tRPC、public API、认证中间件或 ingestion 入口时先读本目录。

## Pre-Development Checklist

- 读 `web/AGENTS.md` 的公共 API 和测试规则。
- 公共 API route 先确认是否需要更新 `fern/apis/**`，不能手改 `generated/**`。
- API handler 复用 `withMiddlewares` 和 `createAuthedProjectAPIRoute`，不要绕过统一认证、限流和错误响应形状。
- 二进制/压缩请求必须关闭 Next body parser，并自己处理 body 读取和 gzip。

## Specs

| 文件 | 使用场景 |
| --- | --- |
| [public-api.md](./public-api.md) | `web/src/pages/api/public/**` route、认证、限流、测试 |

## Quality Check

- `pnpm --filter web run lint`
- Server tests：`pnpm --filter web run test --testPathPatterns="<pattern>"`
- 公共 API 合约变化：补 Fern 源和目标 server API 测试。
