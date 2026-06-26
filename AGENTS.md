# Codex Guidelines for Litefuse

Litefuse is an open source LLM engineering platform for developing, monitoring,
evaluating, and debugging AI applications.
Litefuse monorepo guidance for fast, safe code changes.

## Maintenance Contract
- `AGENTS.md` is a living document.
- Update this file in the same PR when monorepo-level architecture, workflows,
  dependency boundaries, mandatory verification commands, or release/security
  processes materially change.
- For package-local material changes, update the package-local `AGENTS.md` in
  the same PR.
- If no material guidance changed, do not edit AGENTS files.

## Trellis Task Traceability
- All project changes must be backed by an active Trellis task before editing
  files. This includes code, tests, docs, specs, configuration, migrations,
  regenerated outputs, and workflow/process changes.
- Read-only investigation may happen before selecting a task, but any write
  must first create or select the relevant `.trellis/tasks/<task>/` entry.
- Keep requirements, design or implementation notes, validation evidence, and
  follow-up risks in the task artifacts so the change can be audited later.
- If the available task is unrelated or too broad, create a focused Trellis task
  instead of hiding the work under an inaccurate task.
- Commits and PR descriptions must reference the Trellis task and list executed
  verification commands.

## Project Structure & Module Organization
```text
litefuse/
├─ web/                     # Next.js app (UI + tRPC + public REST)
├─ worker/                  # Queue consumers and background processing
├─ packages/shared/         # Shared domain, DB, queue contracts, repositories
├─ generated/               # Generated API clients (do not hand-edit)
├─ fern/                    # API definition sources
└─ scripts/                 # Repo scripts
```

- Package guides:
  - `web/AGENTS.md`
  - `worker/AGENTS.md`
  - `packages/shared/AGENTS.md`
- Dependency direction:
  - `web` -> `@langfuse/shared`
  - `worker` -> `@langfuse/shared`
  - `@langfuse/shared` -> no imports from `web` or `worker`
- Queue payload schemas and queue-name contracts are owned by
  `packages/shared/src/server/queues.ts`.

## Build, Test, and Development Commands
- Install deps: `pnpm install`
- Dev all packages: `pnpm run dev`
- Dev web only: `pnpm run dev:web`
- Dev worker only: `pnpm run dev:worker`
- Codex environment bootstrap: `bash scripts/codex/setup.sh`
- Codex environment maintenance: `bash scripts/codex/maintenance.sh`
- Lint all: `pnpm run lint`
- Typecheck all: `pnpm run typecheck` / `pnpm tc`
- To try running build, always run `pnpm run build:check` and verify that it succeeds. This does not impact running web servers
- If you have to rebuild all for testing, run: `pnpm run build`
- Full reset/bootstrap (destructive): `pnpm run dx`

## Local Development Dependencies
- Default local source development uses remote dependencies on the Rush VM at
  `10.128.9.197`, not local Docker containers.
- SSH maintenance access: `ssh -p 9999 root@10.128.9.197`.
- Remote service root: `/opt/litefuse-dev-infra`.
- Restart remote dependencies with:
  `ssh -p 9999 root@10.128.9.197 '/opt/litefuse-dev-infra/start.sh'`.
- The Rush VM does not provide usable `systemd`, and
  `/etc/supervisor/conf.d` is read-only in this environment. Postgres, Redis,
  and MinIO are managed by the `start.sh` runbook using `nohup` processes.
- Keep local Docker containers for Postgres, Redis, MinIO, and Doris stopped in
  this mode. Do not run `pnpm run infra:dev:up` unless intentionally switching
  back to local dependency containers.
- Postgres:
  - Host/port: `10.128.9.197:5432`.
  - Database/user: `postgres` / `postgres`.
  - App env: `DATABASE_URL` and `DIRECT_URL` point to
    `postgresql://postgres:<password>@10.128.9.197:5432/postgres`.
- Redis:
  - Host/port: `10.128.9.197:6379`.
  - App env: `REDIS_HOST=10.128.9.197`, `REDIS_PORT=6379`, password in
    `REDIS_AUTH`.
- MinIO / S3:
  - API endpoint: `http://10.128.9.197:9000`.
  - Console endpoint: `http://10.128.9.197:9001`.
  - Bucket: `litefuse`.
  - App env: all `LITEFUSE_S3_*_ENDPOINT` values point to
    `http://10.128.9.197:9000`; access keys stay in `.env`.
- Doris:
  - Stream load / FE HTTP endpoint: `http://10.128.9.197:8040`.
  - Query port: `9030`.
  - App env: `DORIS_FE_HTTP_URL`, `DORIS_FE_QUERY_PORT`, `DORIS_DB`,
    `DORIS_USER`, and `DORIS_PASSWORD`.
  - JDBC/MySQL endpoint used for direct checks:
    `jdbc:mysql://dx-pipe-doris-fe-test.zhenguanyu.com:9030/`.
- Do not commit real passwords or access keys. Keep secrets in `.env` or the
  remote `/opt/litefuse-dev-infra/.env`.

Minimum verification matrix:
| Change scope | Minimum verification |
| --- | --- |
| `web/**` only | `pnpm --filter web run lint` + targeted web tests |
| `worker/**` only | `pnpm --filter worker run lint` + targeted worker tests |
| `packages/shared/**` (non-schema) | `pnpm --filter @langfuse/shared run lint` + one targeted web check + one targeted worker check |
| `packages/shared/prisma/**` or `packages/shared/clickhouse/**` | `pnpm --filter @langfuse/shared run lint` + `pnpm run db:generate` + targeted web/worker regressions |
| Public API contract (`web/src/pages/api/public/**`, `web/src/features/public-api/types/**`, `fern/apis/**`) | web lint + targeted server API tests + Fern update/regeneration; never hand-edit `generated/**` |
| Cross-package refactor (`web` + `worker` + `shared`) | `pnpm run lint` + `pnpm run typecheck` + targeted tests per impacted package |

## Coding Style & Naming Conventions
- Keep changes scoped; avoid unrelated refactors.
- Prefer package-local implementation details in package AGENTS files.
- Do not hand-edit generated/build artifacts:
  - `generated/*`
  - `web/.next/*`
  - `web/.next-check/*`
  - `*/dist/*`
  - `packages/shared/prisma/generated/*`

## Testing Guidelines
- Keep each test independent and parallel-safe.
- `web/src/__tests__/server`: avoid `pruneDatabase` calls.
- Client tests contain `....clienttest.ts`
- When you write a test for a bug or similar, write the test that fails first. Check that it fails. Only then fix the bug. Otherwise, the test is not good!

## Commit & Pull Request Guidelines
- Follow Conventional Commits.
- Include AGENTS.md updates in the same PR when guidance materially changes.
- In PR descriptions, list impacted packages and executed verification commands.

## Docs Linking
- Public API contract changes must update Fern sources in `fern/apis/**` and regenerated outputs; do not hand-edit `generated/**`.
- Use repo-relative file paths in docs and runbooks.
- Our docs live in `../litefuse-docs/` which is a different repo. You may always access this.

## Agent-specific Notes
- Root `AGENTS.md` is monorepo-level only.
- Package-local runbooks, commands, and entry points belong in package `AGENTS.md` files.
- Keep guidance DRY: canonicalize to the most specific file.
- Repo-owned Codex cloud bootstrap lives in `scripts/codex/setup.sh` and `scripts/codex/maintenance.sh`; contributors still configure the actual environment in the Codex UI.

## Release Channel
- Release workflow is managed at root (`pnpm run release`).
- Litefuse Cloud deployments are triggered by pushes to `production` (`.github/workflows/deploy.yml`).
- Promote `main` to `production` via `.github/workflows/promote-main-to-production.yml` (manual `workflow_dispatch`).
- Use `pnpm run release:cloud` for CLI-triggered Cloud promotions with preflight branch/migration checks.
- Do not change release/versioning flow without updating this file and impacted package guides.

## GitHub Search
- use the github cli `gh search issues` to search github.

## GitHub Issues and Pull Requests
- Placeholder: add issue triage and PR hygiene conventions used by maintainers.

## Security and Configuration Tips
- Never commit secrets or credentials.
- Keep examples in `.env*.example` files in sync with required env vars.
- Follow `SECURITY.md` for vulnerability reporting/handling.

## Troubleshooting
- Lint/typecheck failures: run `pnpm run lint` and `pnpm run tc`.
- Schema/client drift: run `pnpm run db:generate`.
- Rush dependency issues: run
  `ssh -p 9999 root@10.128.9.197 '/opt/litefuse-dev-infra/start.sh'`.
- Local Docker dependency issues: use `pnpm run infra:dev:up` only after
  intentionally switching back to local containers.
- Use `pnpm run dx` only when destructive reset is intended.

## Git Notes
- Do not use destructive git commands (for example `reset --hard`) unless explicitly requested.
- Do not revert unrelated working-tree changes.
- Keep commits focused and atomic.

## Cursor Rules
- Additional folder-specific rules live in `.cursor/rules/`.
