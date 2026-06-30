# Validate Claude Code and Hermes Litefuse ingestion - Implementation Plan

## Steps

1. 复用测试基线生成 `test_id`。
2. 执行 Claude Code smoke：
   - 记录命令、退出码、JSON 输出。
   - 记录 session_id/model/token 摘要。
   - 使用 TablePro MCP 查询 Litefuse/Doris 证据。
3. 执行 Hermes preflight：
   - `hermes config check`
   - `hermes doctor`
   - `hermes config show` 脱敏摘要
   - plugin list
   - SDK import check
   - env key/base URL 存在性检查
4. 执行 Hermes smoke：
   - `hermes -z` 固定 prompt。
   - 使用 TablePro MCP 查询 Hermes trace。
5. 更新 `validation.md`。
6. 如发现代码问题，补对应 regression，再修改代码。
7. 修改后运行三种 CLI 测试基线。

## Validation Commands

```bash
claude --version
claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json '<prompt>'
hermes --version
hermes config check
hermes doctor
hermes -z '<prompt>'
```

Doris/Postgres 查询使用 TablePro MCP，不使用临时脚本。

## Risks

- Claude Code output 缺失可能是源 telemetry 限制。
- Hermes plugin enabled 但 SDK/env/gateway 未满足时不会写入 Litefuse。
- proxy/no_proxy 可能让 CLI smoke 成功但 telemetry 请求失败。
