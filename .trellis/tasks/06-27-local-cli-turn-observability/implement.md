# Connect local CLI turns to Litefuse - Implementation Plan

## Execution Order

1. 启动子任务 `06-27-local-cli-observability-tests`。
   - 固定三种 CLI smoke command。
   - 固定 test id 生成规则。
   - 固定环境检查和报告格式。
   - 用真实 CLI 执行一次 baseline，记录未修复前证据。
2. 启动子任务 `06-27-codex-turn-input-output-observability`。
   - 先跑测试基线，确认 Codex 空 input/output 仍可复现。
   - 按 `CLI -> API -> processor/converter -> events_full -> repository/API/UI` 定位边界。
   - 只在定位到代码边界后修改代码。
   - 每次修改后运行测试基线并更新报告。
3. 启动子任务 `06-27-claude-hermes-litefuse-ingestion`。
   - 对 Claude Code 和 Hermes 跑真实 smoke turn。
   - 验证 source-provided input/output/prompt 是否进入 Litefuse。
   - 对缺失字段记录源 payload 限制，不伪造输出。
4. 父任务集成复核。
   - 汇总三个子任务的最新报告。
   - 核对三种 CLI 的 trace/session/turn 是否都可查。
   - 核对每次修改是否有报告。

## Validation Commands

通用仓库验证：

```bash
pnpm --filter @langfuse/shared run lint
pnpm --filter web run lint
pnpm --filter @langfuse/shared run typecheck
pnpm --filter web run test -- --runInBand <targeted-test>
```

测试库验证必须使用 TablePro MCP 已保存连接，优先连接：

- `litefuse-doris`
- `litefuse-pg`
- `litefuse-redis`

禁止为验证编写临时数据库脚本。

## Review Gates

- 子任务没有 `prd.md` / `design.md` / `implement.md` 时不进入实现。
- 未完成环境排查时不修改 Codex 映射代码。
- 没有新样本 `events_full` 证据时不宣称端到端修复。
- UI 可见问题没有 Display 层验证时，最终验收必须标记为 pending。

## Risky Areas

- `packages/shared/src/server/otel/CodexLogConverter.ts`
- `packages/shared/src/server/otel/OtelIngestionProcessor.ts`
- `packages/shared/src/server/repositories/events.ts`
- `packages/shared/src/server/repositories/traces.ts`
- `packages/shared/src/server/services/traces-ui-table-service.ts`
- `packages/shared/src/server/services/sessions-ui-table-events-service.ts`
- `web/src/__tests__/server/api/otel/*`
- `web/src/__tests__/server/*trace*`

## Reporting

每次修改后在对应子任务中追加测试报告或验证记录。报告必须包含：

- 修改范围。
- 环境检查。
- CLI 命令、退出码、输出。
- Litefuse/Doris 查询证据。
- input/output/prompt 非空矩阵。
- 失败分类和下一步。
