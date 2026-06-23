# Worker Quality Guidelines

## Standards

- Keep processors idempotent where practical.
- Keep queue payload parsing aligned with `packages/shared/src/server/queues.ts`.
- Prefer explicit env gating for new background consumers.
- Add focused Vitest coverage for queue behavior.

## Forbidden Patterns

- Importing from `web`.
- Defining queue payload contracts only in worker.
- Writing directly to analytics storage from a new path when an existing ingestion service owns that behavior.
- Committing `dist` output.

## Review Checklist

- Does the processor handle empty, invalid, or missing payload data?
- Are retries and side effects safe?
- Are logs useful without exposing sensitive data?
- Does a matching shared contract or test need to change?
