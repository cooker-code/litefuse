# Validate Claude Code and Hermes Litefuse ingestion

## Goal

验证 Claude Code 与 Hermes 的本机 turn 能稳定进入 Litefuse，并能看到 source-provided 的输入、输出和 prompt 证据。

## Confirmed Facts

- Claude Code 脚本入口建议使用 `claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json '提示词'`。
- Claude Code native `claude_code.interaction` span 的输入字段是 `user_prompt`，输出只有在源 payload 带 `response.model_output` 或 raw API body logs 时才能映射。
- Hermes 当前稳定默认链路是 `custom:group-llm`，`hermes -z` 是最小 smoke。
- Hermes 规范优先走 bundled `observability/langfuse` plugin；只有捕获真实 Hermes OTLP payload 后才新增 OTLP handler。
- Hermes plugin 仅 enabled 不等于成功，必须验证 SDK import、env、gateway restart 和 Doris rows。

## Requirements

- 基于测试基线运行 Claude Code 和 Hermes fresh smoke turn。
- 每个 smoke turn 带唯一 `test_id`。
- Claude Code 验证：
  - CLI JSON 输出、session_id、模型、费用/token 摘要。
  - OTel logs/spans 是否进入 Litefuse。
  - `events_full` 是否有 input/output/prompt。
  - 源 payload 不含 assistant text 时记录限制，不伪造 output。
- Hermes 验证：
  - `hermes config check`、`hermes doctor`、`hermes config show` 脱敏摘要。
  - Langfuse plugin 状态。
  - Hermes venv 中 `langfuse` SDK import 状态。
  - `~/.hermes/.env` 是否具备必要 Langfuse key/base URL 的脱敏存在性检查。
  - gateway 是否在配置变化后重启。
  - smoke turn 后 `events_full` 是否出现 `hermes` / `langfuse` tags 或等价证据。
- 不为缺失源字段造假。
- 不把 secrets 写入报告。

## Acceptance Criteria

- [ ] Claude Code fresh smoke turn 输出可断言，并在 Litefuse/Doris 中查到对应 `test_id` 或 session/trace 证据。
- [ ] Claude Code input/prompt 映射非空；output 若为空，有源 payload 证据说明是源限制还是映射问题。
- [ ] Hermes fresh smoke turn 输出可断言，并在 Litefuse/Doris 中查到对应 Hermes trace。
- [ ] Hermes root chain 和至少一个 generation 的 input/output 状态被记录；缺失字段必须有源证据。
- [ ] Claude Code 与 Hermes 的配置、provider、proxy/no_proxy、OTEL/plugin 状态写入测试报告。
- [ ] 修改后重新运行三种 CLI 测试基线，确认没有回归 Codex。

## Out of Scope

- 不猜测 Hermes OTLP log event name。
- 不把 CodeIsland hook、本地 markdown session 文件当作 Litefuse ingestion 成功证据。
- 不修改 Hermes 上游代码。

## Notes

- 该子任务可以在 Codex 修复后做最终集成验证，也可以先独立验证 Claude Code/Hermes 当前状态。
