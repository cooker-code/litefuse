# Worker Logging Guidelines

## Logger

Use the shared `logger` from `@langfuse/shared/src/server` in worker code.

## Context

For queue work, include:

- queue job id
- `projectId`
- object storage `fileKey` when relevant
- external integration id when relevant

## Metrics And Tracing

Existing worker code uses `recordHistogram`, `recordDistribution`, `recordIncrement`, `getCurrentSpan`, and `traceException`. Follow nearby queue processor patterns.

## Sensitive Data

Do not log API keys, secrets, user emails, raw prompts, or raw request bodies unless a task explicitly requires a redacted debug path.
