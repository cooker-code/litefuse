# Connect local CLI turns to Litefuse

## Goal

让本机 Codex、Claude Code、Hermes 三种 CLI 工具的每次 turn 都能稳定进入 Litefuse，并能在数据层和 UI/查询层观测到完整链路：用户输入、模型输出、工具调用输入/输出、使用到的 prompt、模型/provider、错误和耗时。

这个父任务负责总目标、子任务拆分、跨子任务验收和最终集成复核。实际实现应落在子任务中。

## Confirmed Facts

- 命令来源文档：`/Users/blank/note/ima/20260626/Claude_Codex_Hermes_CLI常用命令对比_20260626.md`。
- 文档给出的最小脚本入口：
  - Claude Code：`claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json '提示词'`
  - Codex：`codex exec --skip-git-repo-check --ephemeral --color never --output-last-message /tmp/out.txt '提示词'`
  - Hermes：`hermes -z '提示词'`
- 当前已知问题：Codex 接入仍有问题，turn 中每个节点的 input/output 为空。
- Litefuse OTel 规范要求 UI 可见问题必须按 `Source -> Transform -> Store -> Retrieve -> Display` 验证，不能只用 processor 测试宣称修复。
- Codex/Claude Code 的 prompt log 转换入口在 `packages/shared/src/server/otel/CodexLogConverter.ts`，通用函数名为 `convertOtelLogsToPromptSpans`。
- OTel span ingestion 主处理器在 `packages/shared/src/server/otel/OtelIngestionProcessor.ts`。
- Trace UI 的权威存储验证应看 Doris `events_full`，不能只看物理 `traces` 表。
- 测试库查询必须优先使用 TablePro MCP 已保存连接；不可绕过 TablePro 写临时数据库脚本。
- 已存在相关任务 `06-26-claude-code-input-mapping`，覆盖 Claude Code 和部分 Codex 映射问题；本任务范围更大，包含三种 CLI 的接入、可重复测试和每次修改报告。

## Task Map

| 子任务 | 角色 | 主要验收 |
| --- | --- | --- |
| `06-27-local-cli-observability-tests` | 建立测试基线和报告格式 | 三种 CLI 的最小用例可重复执行；每次修改后能产出测试报告 |
| `06-27-codex-turn-input-output-observability` | 定位并修复 Codex input/output 为空 | 新 Codex turn 的 prompt/input/output 能在 Litefuse 数据层和 UI/查询层证明非空，或证明是工具/环境限制 |
| `06-27-claude-hermes-litefuse-ingestion` | 验证 Claude Code 与 Hermes 接入 | Claude Code 和 Hermes 新 turn 能在 Litefuse 中看到 source-provided 输入/输出与 prompt 证据 |

## Requirements

- 每个子任务开工前必须保持 Trellis traceability：需求、设计、验证证据和遗留风险写入对应 task artifact。
- 先排除环境和工具配置问题，再修改代码。基线排查至少包含：
  - Litefuse dev 服务是否运行。
  - `/api/public/otel/v1/logs` 和 `/api/public/otel/v1/traces` 是否可达。
  - Codex、Claude Code、Hermes 的版本、路径、配置、provider、proxy/no_proxy、OTEL exporter 或插件是否真实生效。
  - Codex Desktop/app-server 是否在配置修改后重启。
  - 新样本是否进入 Doris `events_full`。
  - TablePro MCP 连接状态是否可用。
- 三种 CLI 各至少有一个最小可复现测试用例。每个用例必须包含唯一 test id/session id/prompt 标记，输出可断言。
- 每次代码或配置修改后必须运行测试用例，并生成测试报告。
- 测试报告至少包含：
  - 修改范围。
  - 环境检查结果。
  - 三种 CLI 配置检查结果。
  - 实际命令、退出码、关键输出。
  - Litefuse/Doris 中是否查到对应 trace/session/turn/test id。
  - 每个 turn 节点 input/output/prompt 是否非空。
  - 失败项、证据和下一步判断。
- Codex 空 input/output 修复必须沿完整链路定位：
  - Codex 本地是否发出 OTel logs/traces。
  - Litefuse public OTel API 是否收到。
  - `OtelIngestionProcessor` / `CodexLogConverter` 是否正确提取 prompt、input、output。
  - 写入 Doris `events_full` 的字段是否完整。
  - traces/sessions UI 查询层是否从正确字段展示。
- 不允许伪造测试数据。验证数据必须来自真实 CLI 执行、真实 ingestion/API 流程，或用户明确授权创建的真实测试记录。
- 不提交 secrets、API key 或真实 token。报告和 fixture 中的敏感字段必须脱敏。

## Acceptance Criteria

- [ ] `06-27-local-cli-observability-tests` 完成并通过，留下可重复运行的测试用例和报告模板。
- [ ] `06-27-codex-turn-input-output-observability` 完成并通过，Codex 原问题有代码修复或可复现的环境/工具限制结论。
- [ ] `06-27-claude-hermes-litefuse-ingestion` 完成并通过，Claude Code 与 Hermes 的最新 smoke turn 有 Litefuse 证据。
- [ ] 三种 CLI 都能在 Litefuse 中看到对应 trace/session/turn。
- [ ] 每种 CLI 至少一条新 turn 的用户输入、模型输出、使用到的 prompt 在可查询数据层非空；如果源工具不提供某类输出，任务记录源 payload 证据和限制。
- [ ] Codex turn 节点 input/output 为空的问题被定位到具体边界，并有新样本验证。
- [ ] 每次修改都有测试报告，报告包含命令、退出码、Doris/Litefuse 证据和风险。
- [ ] 最终收口前完成父任务集成复核，确认子任务验收没有互相矛盾或遗漏。

## Out of Scope

- 不重构 Litefuse 整体 trace/session 数据模型，除非 Codex 修复必须触及且有独立设计。
- 不为缺少源数据的 CLI 伪造 assistant output 或工具输入/输出。
- 不把 secrets、真实 API key、token 写入仓库、任务文档或测试报告。
- 不绕过 TablePro MCP 直接查询或修改测试库。

## Open Questions

- Codex input/output 为空是环境配置、进程未重启、OTEL exporter 未生效、转换器映射、存储写入还是读取展示层问题，需要由子任务用新样本证明。
- Hermes 是继续走现有 Langfuse SDK plugin，还是需要新增 OTLP handler，必须先捕获真实 Hermes payload 后决定。

## Notes

- 本父任务不直接开始实现。实际执行顺序建议先做测试基线，再修 Codex，最后做 Claude/Hermes 集成验收。
