# Litefuse Thinking Guides

本目录是跨包思考清单，不替代具体 code-spec。真正的实现规则在 `root/`、`web/`、`worker/`、`shared/` 下。

---

## Available Guides

| Guide | Purpose | When to Use |
|-------|---------|-------------|
| [Code Reuse Thinking Guide](./code-reuse-thinking-guide.md) | Identify patterns and reduce duplication | When you notice repeated patterns |
| [Cross-Layer Thinking Guide](./cross-layer-thinking-guide.md) | Think through data flow across layers | Features spanning multiple layers |

---

## Quick Reference

### When to Think About Cross-Layer Issues

- [ ] 改动同时触及 `web`、`worker`、`packages/shared`。
- [ ] 新增或改变 API、queue payload、OTLP payload、数据库 schema、环境变量。
- [ ] 数据格式在 route、shared processor、worker、Doris/Postgres 之间转换。
- [ ] 多个消费者需要读取同一个非类型化 payload。

→ Read [Cross-Layer Thinking Guide](./cross-layer-thinking-guide.md)

### When to Think About Code Reuse

- [ ] 新 route 和已有 public API route 相似。
- [ ] 新队列处理器和已有 `worker/src/queues/**` 模式相似。
- [ ] 新 OTel 转换和已有 `OtelIngestionProcessor` 能复用。
- [ ] 两处以上读取同一个 payload 字段并做本地 cast。
- [ ] 新增常量、配置或 helper。

→ Read [Code Reuse Thinking Guide](./code-reuse-thinking-guide.md)

## Required First Search

新增入口或 helper 前先搜索同类实现：

```bash
rg "createAuthedProjectAPIRoute|OtelIngestionProcessor|QueueName|processToIngestionEvents"
```
