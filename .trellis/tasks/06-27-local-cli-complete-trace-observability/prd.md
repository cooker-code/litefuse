# Validate complete local CLI trace observability

## Goal

让本机 Codex、Claude Code、Hermes 三种 CLI 工具稳定接入 Litefuse，并用真实 CLI 执行、TablePro 数据层查询和 Litefuse UI 查看证明每次会话 / turn 的关键追踪指标可观测。

本子任务聚焦完整基线、可重复测试方案和首轮结果文档；代码修复只在基线证明问题边界后进行。

## User Value

- 用户能从 Litefuse UI 追踪一次本机 CLI 会话调用了什么、模型回复了什么、是否触发工具、工具输入输出是什么、使用了哪个模型/provider、是否报错以及耗时。
- 后续改 Codex / Claude Code / Hermes 接入时，有固定测试用例和报告格式，不再靠临时手工判断。

## Confirmed Facts

- 命令来源文档：`/Users/blank/note/ima/20260626/Claude_Codex_Hermes_CLI常用命令对比_20260626.md`。
- 文档给出的脚本入口：
  - Claude Code：`claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json '提示词'`
  - Codex：`codex exec --skip-git-repo-check --ephemeral --color never --output-last-message /tmp/out.txt '提示词'`
  - Hermes：`hermes -z '提示词'`
- 父任务已确认 Litefuse trace UI 的权威存储验证应看 Doris `events_full`，不能只看物理 `traces` 表。
- 当前用户要求恢复 TablePro 优先：数据库验证优先使用 TablePro MCP 已保存连接；可以直接操作数据库，但不能模拟数据。
- 当前用户要求 Codex 优先使用原生 OTEL；hook/transcript 只能作为 fallback 或差异证据，不能直接作为主方案。
- 现有相关代码路径包括：
  - `packages/shared/src/server/otel/CodexLogConverter.ts`
  - `packages/shared/src/server/otel/OtelIngestionProcessor.ts`
  - `packages/shared/src/server/otel/codexSpanSemantics.ts`
  - `packages/shared/src/server/repositories/trace-representative-order.ts`
  - `packages/shared/src/server/services/traces-ui-table-service.ts`
  - `packages/shared/src/server/services/sessions-ui-table-events-service.ts`
  - `web/src/__tests__/server/api/otel/*`
- 工作区已有较多未提交改动，执行本任务时不得回退无关改动。

## Requirements

- 先读取现有代码、配置、任务和命令文档，形成当前基线，再决定是否修改代码。
- 基线检查必须覆盖：
  - Litefuse dev 服务是否运行。
  - `/api/public/otel/v1/logs` 与 `/api/public/otel/v1/traces` 是否可达。
  - worker 是否把 OTel queue 写入 Doris `events_full`。
  - Codex、Claude Code、Hermes 的版本、路径、provider、proxy/no_proxy、API key / auth、OTEL exporter 或插件配置。
  - Codex CLI 与 Desktop 内置 CLI 版本是否一致，Desktop / app-server 是否需要重启。
  - TablePro `litefuse-doris`、`litefuse-pg`、`litefuse-redis` 连接状态。
- 每种 CLI 设计并执行至少一条普通问答最小用例：
  - 使用唯一 `test_id`。
  - prompt 固定、简短、可断言。
  - 输出要求为固定 JSON。
- 第一阶段测试收窄为三类最小场景：
  - 普通问答：证明 user input、assistant output、prompt、model/provider、耗时。
  - 工具调用：每种 CLI 在可行范围内触发一次真实工具或 shell/file 操作，并观察工具 input/output；无法触发时记录工具限制。
  - 错误/异常：触发一条可控失败或非零状态，观察 Litefuse 是否记录 error/status/duration。
- Codex 诊断必须优先回答：
  - Codex 原生 OTEL logs/traces 是否包含 prompt、assistant output、工具调用 input/output、error、duration、model/provider。
  - Litefuse `CodexLogConverter` / `OtelIngestionProcessor` 是否保留这些 source-provided 字段。
  - 如果原生 OTEL 缺 assistant output 或工具 body，必须用 raw payload / 捕获证据说明，不伪造字段。
- 验证数据必须来自真实 CLI 执行和真实 Litefuse ingestion/API 流程；不得手动插入模拟 trace。
- 数据库验证优先使用 TablePro MCP。只有 TablePro 工具本身不可用时，才记录阻塞或请求用户处理。
- 最终查看必须从 Litefuse UI 发起，至少打开新样本 trace detail；必要时补 session 页面。
- 每次代码、测试、配置或 hook 修改后，都要追加测试报告，包含修改范围、命令、退出码、Doris/TablePro 证据、UI 证据和风险。

## Acceptance Criteria

- [ ] 代码与配置基线已经记录到 `validation.md`，包括现有 OTEL ingestion、Codex converter、trace representative、UI service 路径。
- [ ] TablePro 连接状态已验证，且数据层查询通过 TablePro 执行并记录证据。
- [ ] 三种 CLI 普通问答用例可重复执行，并在 Litefuse 中查到对应 trace/session/turn/test_id。
- [ ] 三种 CLI 普通问答的 user input、assistant output、prompt/test_id、model/provider、duration 在数据层或 UI 层有证据；缺失字段有源 payload 解释。
- [ ] 至少完成一轮工具调用用例设计和执行；每种 CLI 的工具 input/output 有证据或有明确源限制记录。
- [ ] 至少完成一轮错误/异常用例设计和执行；error/status/duration 有证据或有明确源限制记录。
- [ ] Codex 原生 OTEL 覆盖范围已经用真实 payload / events_full / UI 证据说明，hook/transcript fallback 与原生 OTEL 差异被明确记录。
- [ ] 如果发生代码或配置修改，修改后重新运行三工具测试，并追加测试报告。
- [ ] `validation.md` 汇总最终过程、结果、失败边界、下一步风险和 UI 截图/URL。

## Out of Scope

- 不为了让字段非空而把 token count、duration、tool id、stop reason 伪装成 input/output。
- 不手工插入模拟 trace、模拟 observation 或模拟测试数据。
- 不提交 secrets、API key、真实 token。
- 不在本子任务内重构完整 trace/session 数据模型；若基线证明需要大改，拆出新的实现子任务。

## Open Questions

- Codex 原生 OTEL 是否能覆盖 assistant final output 和工具调用 body，需要由基线捕获证明。
- 三种 CLI 的“工具调用”最小可控用例是否都能在非交互模式稳定触发，需要先读取命令能力和现有 hook/OTEL 实现后确定。
