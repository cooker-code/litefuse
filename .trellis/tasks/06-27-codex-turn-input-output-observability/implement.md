# Fix Codex turn input output observability - Implementation Plan

## Steps

1. 运行测试基线子任务产出的 Codex smoke。
2. 记录 Codex CLI 和 Desktop 内置 CLI 版本、`codex doctor`、OTEL 配置摘要。
3. 确认 Codex Desktop/app-server 重启状态；必要时要求或执行重启步骤后再采样。
4. 用唯一 `test_id` 生成 fresh Codex turn。
5. 使用只读 Doris 脚本查询 `events_full`，确认是否有 rows、input/output/prompt、parent/child 关系。
6. 如果 `events_full` 缺字段：
   - 捕获或定位 Litefuse 收到的 OTel logs/traces shape。
   - 增加 converter/processor fixture regression。
   - 修改映射逻辑。
7. 如果 `events_full` 有字段但读取层空：
   - 增加 repository/service regression。
   - 修改代表行选择或字段投影。
8. 如果读取层有字段但 UI 空：
   - 增加 UI/table projection regression。
   - 做浏览器或 in-app UI backtest。
9. 每次修改后运行三种 CLI 测试基线并追加报告。

## Validation Commands

按实际修改范围选择：

```bash
pnpm --filter @langfuse/shared run lint
pnpm --filter web run lint
pnpm --filter web run test -- --runInBand web/src/__tests__/server/api/otel/codexLogConverter.servertest.ts
pnpm --filter web run test -- --runInBand web/src/__tests__/server/api/otel/otelMapping.servertest.ts
pnpm --filter web run test -- --runInBand web/src/__tests__/server/traces-ui-table.servertest.ts
pnpm --filter web run test -- --runInBand web/src/__tests__/server/sessions-ui-table.servertest.ts
```

## Report Requirement

每次修复尝试后必须在 `validation.md` 追加：

- 修改文件。
- 失败边界。
- 测试命令与结果。
- Doris/Litefuse 证据。
- UI 浏览器证据。
- 是否影响 Claude Code/Hermes。
