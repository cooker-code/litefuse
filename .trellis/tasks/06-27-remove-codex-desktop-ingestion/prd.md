# Remove Codex Desktop ingestion

## Goal

彻底停止把 Codex Desktop / Codex CLI 的本机运行内容采集到 Litefuse。用户已经多次尝试过滤或修补 Codex trace 展示，但结果仍包含大量非用户发起节点，例如 `thread/list`、`model/list`、`config/read` 等控制面 span；本次不再继续优化 Codex 观测质量，而是下线 Codex 采集链路。

保留 Claude Code、Hermes 和通用 OTel ingestion 的可用性。

## Requirements

- 从本机 Codex 配置中删除 Litefuse OTel exporter，避免 Codex Desktop 继续向本地 Litefuse 发送 logs/traces。
- 从本机 Codex hooks 中移除 Litefuse 上报 hook，避免 Stop hook 同步 Codex session 或回填 Codex 输出。
- Litefuse OTel logs 转换器不再接受 `codex.user_prompt`、`codex.tool_result`、`codex.assistant_output` 等 Codex 专用事件。
- Litefuse OTel trace processor 遇到 Codex native telemetry 来源时直接丢弃，不因 input/output 或 error 信号保留。
- 删除或废弃 Codex output fallback / smoke 采集脚本入口，避免测试工具继续主动生成 Codex 采集数据。
- 更新 Trellis OTel ingestion spec，把旧的“过滤 Codex control-plane span”规则替换成“Codex 来源不采集”规则。
- 不删除历史 Doris 数据；历史 Codex trace 是否清理是单独数据治理任务。

## Acceptance Criteria

- [ ] `~/.codex/config.toml` 的活动配置不再包含 Litefuse OTel `[otel]` exporter。
- [ ] `~/.codex/hooks.json` 不再引用 `~/.codex/hooks/langfuse_hook.py`。
- [ ] `convertOtelLogsToPromptSpans` 对 Codex log events 返回 `converted = 0` 且不生成 `resourceSpans`。
- [ ] `OtelIngestionProcessor.processToIngestionEvents` 对 Codex native resource/scope spans 返回空事件列表。
- [ ] Claude Code prompt logs、Claude Code raw API body logs、Claude Code native interaction/tool span 映射仍有测试覆盖。
- [ ] 聚焦 lint/test 通过，至少包含 OTel converter/processor 相关测试。

## Notes

- 用户给出的当前失败证据：Litefuse UI trace `9e2d608e05de985dd4d93f02edfb44af` 中有大量不清楚用途的 Codex Desktop 内部节点。
- 本次验收重点是停止新增采集，不承诺清理既有 `events_full` 历史记录。
