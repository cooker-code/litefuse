# Fix Codex turn input output observability

## Goal

定位并修复 Codex 接入 Litefuse 后 turn 节点 input/output 为空的问题。修复结论必须来自新样本端到端证据，不能只靠猜测或单层测试。

## Confirmed Facts

- 用户报告 Codex 的 turn 中每个节点 input/output 为空。
- Codex 测试入口应使用 `codex exec --skip-git-repo-check --ephemeral --color never --output-last-message /tmp/out.txt '提示词'`。
- Codex Desktop 内置 CLI 和 PATH 中的 Codex CLI 可能版本不同，测试报告必须记录两者版本。
- Codex native trace exporter 可能将 environment 写成 resource attribute `env`，Litefuse 需要映射到 `environment`。
- Codex native app traces 可能包含 `persist_rollout_items`、`auth` 等内部 spans；UI 代表行应优先选择有语义的 agent rows。
- 现有相关代码包括 `CodexLogConverter.ts`、`OtelIngestionProcessor.ts`、trace/session repository 和 UI table services。

## Requirements

- 修复前必须先运行 `06-27-local-cli-observability-tests` 的 baseline，确认问题是否仍可复现。
- 先排除环境问题：
  - Codex CLI 版本和 Desktop 内置 CLI 版本。
  - `codex doctor`。
  - Codex OTEL logs/traces exporter 配置。
  - Codex Desktop/app-server 是否已在配置后重启。
  - Litefuse dev 服务和 OTEL endpoint 是否可达。
  - 新 Codex turn 是否进入 `events_full`。
- 沿完整链路定位，不跳层：
  - Codex 本地是否发出 OTEL logs/traces。
  - Litefuse API 是否收到。
  - converter/processor 是否映射 prompt/input/output。
  - Doris `events_full` 是否写入对应字段。
  - repository/API/UI 是否取了正确代表行。
- 如果源 payload 本身不包含 assistant output 或工具 input/output，必须记录源限制，不伪造字段。
- 如果修改 OTel 转换或读路径，必须增加 targeted regression。
- UI 可见问题必须有新样本 Store/Retrieve/Display 证据；无法跑 UI 时不得关闭验收。

## Acceptance Criteria

- [ ] baseline 报告证明 Codex 当前问题的实际边界。
- [ ] Codex smoke turn 使用唯一 `test_id`，CLI 输出可断言。
- [ ] `events_full` 中能查到新 Codex turn，并记录 trace/session/observation 摘要。
- [ ] 如果 `events_full.input` / `events_full.output` 为空，任务记录上游 payload 或转换证据证明原因。
- [ ] 如果代码修复发生，新增或更新 processor/converter/repository targeted tests。
- [ ] 修改后重新运行三种 CLI 测试基线，并在报告中说明 Codex、Claude Code、Hermes 是否受影响。
- [ ] 新 Codex turn 的 input/output/prompt 在可查询数据层非空；如果 output 或工具 body 是源限制，记录真实 payload 证据。
- [ ] trace/session UI 或等价读取层验证显示修复后的 Codex turn 不再以空 input/output 作为默认代表。

## Out of Scope

- 不为了填空把 token count、stop reason、duration、tool id 当作 input/output。
- 不修改 Codex CLI 本身，除非明确定位为本地配置或插件问题。
- 不回填历史空数据，除非另开设计。

## Notes

- 该子任务依赖测试基线子任务先产出可重复验证入口。
