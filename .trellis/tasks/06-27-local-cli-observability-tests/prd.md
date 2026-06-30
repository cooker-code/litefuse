# Build CLI observability test harness

## Goal

创建可重复运行的本机 CLI observability 测试基线，覆盖 Codex、Claude Code、Hermes 三种工具，并固定每次修改后必须输出的测试报告格式。

该子任务是父任务的第一步。没有这个基线，不进入 Codex 代码修复。

## Confirmed Facts

- 命令来源文档：`/Users/blank/note/ima/20260626/Claude_Codex_Hermes_CLI常用命令对比_20260626.md`。
- 最小脚本入口：
  - Claude Code：`claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json '提示词'`
  - Codex：`codex exec --skip-git-repo-check --ephemeral --color never --output-last-message /tmp/out.txt '提示词'`
  - Hermes：`hermes -z '提示词'`
- Codex stdout 可能混入日志，最终答案优先读取 `--output-last-message` 指向的文件。
- Hermes 不能只看 `doctor`，必须跑真实 `hermes -z`。
- Claude Code 脚本模式要显式指定 permission mode 和 no session persistence。

## Requirements

- 设计三种 CLI 的最小测试用例，每个用例包含唯一 `test_id`。
- prompt 必须固定、简短、可断言，并包含 `test_id` 标记。
- 输出必须可判断，优先要求返回固定 JSON 或固定短文本。
- 测试基线必须先做环境排查：
  - Litefuse dev 服务和 OTel endpoint。
  - Codex CLI 和 Desktop 内置 CLI 版本。
  - Claude Code 版本。
  - Hermes 版本、provider、config check、doctor、真实 oneshot。
  - proxy/no_proxy 和相关 telemetry 配置。
  - Doris query/stream-load 可达性，尤其是本地代理变量是否绕过远端 Doris。
- 测试报告必须能区分 CLI 命令成功、telemetry 未到达、Doris 未写入、读取层为空、源工具不提供字段等情况。
- 当前 task 明确按用户最新指令绕过 TablePro：数据库验证可使用只读脚本查询真实测试库，但不得写入或伪造测试数据。
- 数据库证据不能替代 UI 验证；最终结论必须打开 Litefuse UI 并确认对应 `test_id` 的展示状态。
- 不提交 secrets 或完整敏感环境变量。

## Acceptance Criteria

- [x] 三种 CLI 的测试命令、预期输出、失败条件写入任务文档或测试文件。
- [x] 每个测试用例生成或携带唯一 `test_id`，可用于查询 Litefuse/Doris。
- [x] 报告模板覆盖环境检查、CLI 结果、Litefuse/Doris 证据、input/output/prompt 矩阵和失败分类。
- [x] 至少执行一次 baseline 测试，并记录真实结果。
- [x] baseline 明确说明 Codex 当前 input/output 是否仍为空，并同时标注 Doris 边界和 UI 边界证据。
- [x] 后续子任务可以复用该测试基线作为每次修改后的验证入口。

## Out of Scope

- 不修复 Codex input/output 空字段。
- 不新增 Hermes OTLP handler。
- 不做 UI 样式或产品页面改造。

## Notes

- 如果测试实现需要新增脚本，优先放在仓库已有脚本结构或测试目录中，并遵守 package-local 规则。
- 当前测试入口：`scripts/run-local-cli-observability-smoke.sh`。
- 当前只读 Doris 查询入口：`scripts/query-local-cli-observability-doris.mjs`。
- 用户已明确要求不再等待 TablePro 配置；后续数据库查询可用脚本完成，但最终验收仍必须浏览器打开 Litefuse UI。
- 2026-06-27 baseline 结论：修复 dev worker `NO_PROXY/no_proxy` 后，Doris stream load 恢复；本次三种 CLI smoke 均成功，但三个 `test_id` 在 `events_full` 120 分钟窗口内均无命中。同期 Codex spans 已进入 `events_full` 和 UI，但 input/output 为空；UI trace detail 显示 `Input null`、`Output undefined`。
