# Worker Directory Structure

## Layout

```text
worker/src/
├── app.ts                  # Express app and worker registration
├── index.ts                # Bootstrap
├── queues/                 # BullMQ processors and worker manager
├── features/               # Background feature modules
├── services/               # Ingestion, Doris, DLQ, and integration services
├── backgroundMigrations/   # Background migration jobs
├── scripts/                # Operational scripts
└── __tests__/              # Vitest tests
```

## Rules

- Queue processors live in `worker/src/queues/**`.
- Feature-specific async logic can live in `worker/src/features/<feature>/**`.
- Shared queue schemas and reusable server contracts stay in `packages/shared`.
- Do not import from `web`.

## Examples

- `worker/src/queues/otelIngestionQueue.ts`
- `worker/src/queues/workerManager.ts`
- `worker/src/services/IngestionService/**`
- `worker/src/services/DorisWriter/**`
