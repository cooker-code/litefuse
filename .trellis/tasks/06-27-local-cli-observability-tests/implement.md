# Build CLI observability test harness - Implementation Plan

## Steps

1. 读取命令来源文档并确认当前 CLI 入口仍可用。
2. 设计 `test_id` 规则，例如 `lf-cli-obs-<tool>-<timestamp>`。
3. 实现或记录三种 smoke command：
   - Claude Code JSON output。
   - Codex `--output-last-message`。
   - Hermes `-z`。
4. 实现环境 preflight：
   - `claude --version`
   - `codex --version`
   - `/Applications/Codex.app/Contents/Resources/codex --version`
   - `codex doctor`
   - `hermes --version`
   - `hermes config check`
   - `hermes doctor`
   - `hermes config show` 的脱敏摘要
   - Litefuse endpoint 可达性
5. 使用只读 Doris 脚本查询 `events_full`，按 `test_id` 汇总 trace/session/turn。
6. 使用浏览器打开 Litefuse UI，验证对应 trace/detail 是否展示 input/output/prompt。
7. 将 baseline 结果写入 `validation.md`。

## Validation

- CLI 命令能真实执行。
- 报告能说明失败边界，而不是只说失败。
- Doris query port、worker stream load、UI display 分开记录。
- 不产生 secrets 泄漏。
- 数据库脚本只读，不写入、不伪造测试数据。

## Start Gate

开始实现前确认父任务 `06-27-local-cli-turn-observability` 仍处于 planning 或子任务被设为 active task。
