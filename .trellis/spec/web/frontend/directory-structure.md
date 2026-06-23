# Web Frontend Directory Structure

## Ownership

Frontend code lives under `web/src`. The Pages Router remains the primary routing model.

## Layout

```text
web/src/
├── pages/                 # Route entry points and API routes
├── features/              # Feature-owned UI, hooks, server helpers, pages
├── components/            # Shared reusable UI components
├── server/                # tRPC server root and backend helpers
└── __tests__/             # Server/client/e2e test projects
```

## Feature Organization

Prefer feature folders for product areas:

- `web/src/features/prompts/**`
- `web/src/features/datasets/**`
- `web/src/features/scores/**`
- `web/src/features/public-api/**`

Feature folders may contain `components`, `hooks`, `server`, `lib`, `utils`, `pages`, or `contexts` when those responsibilities exist.

## Rules

- Add UI close to the owning feature first.
- Move code to `web/src/components/**` only when multiple features reuse it.
- Keep server helpers under feature `server` folders or `web/src/server/**`; components should not know database shapes.
- New route entry points go under `web/src/pages/**`.
