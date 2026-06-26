# Queue Processing

## Ownership

队列合约归 `packages/shared/src/server/queues.ts`，worker 只消费合约。新增 payload 字段时：

1. 更新 shared zod schema 和类型。
2. 更新 producer。
3. 更新 worker processor。
4. 补 worker 回归测试。

不要在 worker processor 里临时读取不存在于 shared schema 的字段。

## OTel Ingestion Queue

OTel spans 的主流程：

```text
web API route -> OtelIngestionProcessor.publishToOtelIngestionQueue
  -> S3/MinIO event object
  -> OtelIngestionQueue
  -> worker/src/queues/otelIngestionQueue.ts
  -> OtelIngestionProcessor.processToIngestionEvents
  -> DorisWriter / IngestionService
```

参考文件：

- `packages/shared/src/server/otel/OtelIngestionProcessor.ts`
- `packages/shared/src/server/redis/otelIngestionQueue.ts`
- `worker/src/queues/otelIngestionQueue.ts`
- `worker/src/queues/__tests__/otelDirectEventWrite.test.ts`

## Processor Rules

- 从 job payload 读取 `projectId`、`publicKey`、`fileKey`，不要从全局状态推断项目。
- 下载对象存储内容后再解析 JSON；解析失败要记录日志和异常指标。
- observations 和 non-observations 的分流沿用 `getDorisEntityType`。
- 影响 eval 调度时检查 `convertEventRecordToObservationForEval` 和 observation eval tests。

## Verification

OTel / ingestion 队列改动至少选择：

- `pnpm --filter worker run test -- otelDirectEventWrite.test.ts`
- `pnpm --filter worker run test -- otelMetadataProcessing.test.ts`
- `pnpm --filter worker run test -- otelToObservationForEval.test.ts`
