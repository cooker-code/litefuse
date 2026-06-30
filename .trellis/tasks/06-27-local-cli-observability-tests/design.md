# Build CLI observability test harness - Design

## Test Shape

每个 CLI 测试用例由四段组成：

1. 环境检查。
2. 执行真实 CLI smoke command。
3. 使用 `test_id` 查询 Litefuse/Doris 证据。
4. 输出测试报告。

建议 prompt 模板：

```text
只返回 JSON：{"ok":true,"tool":"<tool>","test_id":"<test_id>"}
```

工具输出需要和 prompt 中的 `test_id` 可对应。Litefuse 查询也用同一个 `test_id`。

## Evidence Matrix

| 层级 | 证据 |
| --- | --- |
| CLI | command、exit code、stdout/stderr、最终输出 |
| Config | 版本、provider、OTEL endpoint、proxy/no_proxy、关键配置是否存在 |
| API | OTel endpoint 可达，必要时记录 HTTP status |
| Store | `events_full` 中能查到 `test_id` |
| Retrieve | trace/session 查询能返回对应 input/output/prompt |
| Display | 浏览器打开 Litefuse UI，确认对应 `test_id` 的 trace/detail 展示 |

## Report Format

报告建议写入子任务 `validation.md`，每次追加一节：

```markdown
## YYYY-MM-DD HH:mm - <change summary>

| 项 | Codex | Claude Code | Hermes |
| --- | --- | --- | --- |
| 命令退出码 | | | |
| 预期输出 | | | |
| 实际输出 | | | |
| Litefuse trace/session | | | |
| events_full 命中 | | | |
| input 非空 | | | |
| output 非空 | | | |
| prompt 非空 | | | |
| 结论 | | | |

### 失败项

### 下一步
```

## Query Rule

当前 task 按用户最新指令绕过 TablePro，不再把 TablePro 配置问题作为阻塞项。

- Doris 查询只能是只读查询，入口为 `scripts/query-local-cli-observability-doris.mjs`。
- 查询前先确认 `DORIS_FE_QUERY_PORT` 可用，`events_full` 有真实行，且 worker stream load 不再报 502。
- 查询使用真实 CLI smoke 产生的 `test_id`，不能伪造测试数据。
- 查询结果必须标注边界：Doris 有行、input/output/prompt 是否非空、UI 是否展示。
- UI 验证必须使用浏览器打开项目地址完成，不能只用 Doris 查询或 API 响应代替。
