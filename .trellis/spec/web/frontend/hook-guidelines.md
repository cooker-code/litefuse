# Web Hook Guidelines

## Location

Feature hooks live under `web/src/features/<feature>/hooks/**`. Shared hooks belong only in shared component or utility areas when multiple features need them.

Examples:

- `web/src/features/filters/hooks/**`
- `web/src/features/datasets/hooks/**`
- `web/src/features/scores/hooks/**`
- `web/src/features/table/hooks/**`

## Data Fetching

Use existing tRPC / React Query patterns. Do not call database or repository code from browser hooks.

## Side Effects

- Keep `useEffect` dependencies explicit.
- Prefer derived render state over duplicated local state.
- For URL/query-param state, follow existing feature hooks before creating a new parser.

## Tests

Client behavior belongs in `*.clienttest.ts(x)` files. Server behavior belongs in `*.servertest.ts`.
