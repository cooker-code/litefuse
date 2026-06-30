# Connect local CLI turns to Litefuse - Design

## Architecture

目标链路按工具分为三条 source path，但进入 Litefuse 后统一按 OTel/Langfuse ingestion 验证：

```text
Codex CLI/Desktop -> OTel logs/traces -> Litefuse public OTEL API -> OTel queue -> converter/processor -> events_full -> repository/API/UI
Claude Code CLI -> OTel logs/traces -> Litefuse public OTEL API -> OTel queue -> converter/processor -> events_full -> repository/API/UI
Hermes CLI -> Hermes Langfuse plugin or captured OTLP path -> Litefuse ingestion -> events_full -> repository/API/UI
```

关键设计点：

- 测试用例必须从真实 CLI 命令开始，不能直接调用 processor 伪造成功。
- 每次 smoke prompt 带唯一 `test_id`，以便 CLI 输出、OTEL payload、Doris `events_full` 和 UI/查询层可以串起来。
- 数据层以 `events_full` 为权威，不以物理 `traces` 表是否有行作为成功标准。
- UI 可见问题必须补 `Store -> Retrieve -> Display` 验证；底层单元测试只算部分证据。
- Hermes 优先验证现有 Langfuse SDK plugin。只有捕获到真实 Hermes OTLP logs payload 后，才设计新增 OTLP handler。

## Boundaries

| 边界 | 责任 | 失败信号 |
| --- | --- | --- |
| CLI -> local config | 工具真实发出 telemetry | 命令成功但 Litefuse 无新 test id |
| local config -> Litefuse API | endpoint、key、proxy、进程重启正确 | OTel endpoint 无请求或认证失败 |
| API -> processor/converter | 解析 logs/spans 并映射 input/output/prompt | processor 测试失败或 `events_full` 字段为空 |
| processor -> Doris | worker 成功写入 `events_full` | API 有请求但 Doris 无行 |
| Doris -> repository/API/UI | 读路径选择正确代表行与字段 | `events_full` 有值但 UI/trace/session 查询为空 |

## Data Contract

每个测试样本至少记录：

- `test_id`
- `tool`: `codex` / `claude-code` / `hermes`
- `command`
- `exit_code`
- `expected_output`
- `actual_output`
- `session_id` 或工具返回的等价 id
- `trace_id` / `observation_id`，如果 Litefuse 可查到
- `events_full` rows 的 input/output/prompt/tags/model/provider/environment 摘要
- 失败原因分类：环境、工具配置、OTEL 传输、转换、存储、读取展示、源工具限制

## Compatibility

- 保留已有 Claude Code input mapping 任务的结论，不重复实现已完成映射。
- Codex CLI 与 Codex Desktop 内置 CLI 版本可能不同，测试报告必须分别记录版本。
- 不改变 release/versioning 流程。
- 不 hand-edit `generated/**` 或 build artifact。

## Rollback

- 测试脚本或报告模板可直接删除或回退，不影响 ingestion。
- OTel 转换逻辑修改必须有 fixture regression；若新 handler 误伤未知 source，回滚 handler 并保留负例测试。
- UI/repository 代表行选择修改必须保留 root trace identity 字段，避免修 input/output 时破坏 trace/session 链接。
