# Worker Error Handling

## Patterns

- Queue processors should catch top-level failures, log enough job context, and let BullMQ retry/dead-letter behavior handle the job.
- Use shared error types when the worker is enforcing shared domain rules.
- Preserve `projectId`, queue job id, and storage file key in logs for ingestion failures.

## Reference Files

- `worker/src/queues/otelIngestionQueue.ts`
- `worker/src/queues/workerManager.ts`
- `worker/src/services/dlq/**`

## Avoid

- Swallowing errors without metrics or logs.
- Retrying inside a processor without checking whether BullMQ already owns retry.
- Logging secrets, API keys, or raw sensitive payload fields.
