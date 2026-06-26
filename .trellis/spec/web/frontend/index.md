# Web Frontend Spec

修改 UI、页面路由、组件、client tests 时读本文件。

## Pre-Development Checklist

- 路由入口优先放在 `web/src/pages/**`，不要为同一路径新增重复 `src/app/**` route。
- 功能代码优先放 `web/src/features/<feature>/**`。
- 通用组件放 `web/src/components/**`。
- Server 测试用 `*.servertest.ts`，client 测试用 `*.clienttest.ts(x)`。
- 在 `web/src/__tests__/server` 中避免 `pruneDatabase`。

## Local Patterns

- App shell/provider：`web/src/pages/_app.tsx`。
- tRPC 根：`web/src/server/api/root.ts`。
- tRPC 过程和上下文：`web/src/server/api/trpc.ts`。
- 公共 API UI 数据读写要通过 feature server 层或已有 hooks，不要在组件里拼数据库形状。

## Verification

- `pnpm --filter web run lint`
- `pnpm --filter web run test-client --testPathPatterns="<pattern>"`
- `pnpm --filter web run test:e2e`：只在用户流程或路由行为变化时运行。
