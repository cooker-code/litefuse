# Worker Database Guidelines

## Ownership

Database schema and clients are owned by `packages/shared`, not `worker`.

Key paths:

- `packages/shared/prisma/schema.prisma`
- `packages/shared/src/db.ts`
- `packages/shared/src/server/repositories/**`
- `packages/shared/src/server/clickhouse/**`
- `packages/shared/src/server/doris/**`

## Worker Usage

Worker may use shared clients and repositories for background processing, for example `prisma`, Doris writing services, and ingestion helpers.

## Rules

- Schema changes require shared package updates and `pnpm run db:generate`.
- Worker-only code should not define a second copy of schema or queue payload types.
- Analytics writes must be validated against the relevant ingestion or Doris tests.
