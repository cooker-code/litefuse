# Bootstrap Litefuse Trellis Specs

## Goal

Initialize Trellis for the Litefuse monorepo and replace the default bootstrap template text with source-backed project specs.

## Scope

- Trellis configuration: `.trellis/config.yaml`
- Project specs:
  - `.trellis/spec/root/project/**`
  - `.trellis/spec/web/**`
  - `.trellis/spec/worker/**`
  - `.trellis/spec/shared/**`
  - `.trellis/spec/guides/index.md`
- Deployment note: `docs/deployment.md`

## Requirements

- Capture the real monorepo ownership boundaries: `web`, `worker`, `packages/shared`, root workflows.
- Preserve root and package-local `AGENTS.md` as the primary existing convention source.
- Document local source development separately from full Docker self-host deployment.
- Include concrete file paths and validation commands.
- Do not hand-edit generated outputs or build artifacts.

## Acceptance Criteria

- [x] Trellis is initialized in the repository.
- [x] `packages/shared` is configured as a Trellis package.
- [x] Root, web, worker, and shared specs contain Litefuse-specific rules.
- [x] Deployment documentation explains why local source startup should not use Docker web/worker containers.
- [x] Spec files have no default template text.

## Notes

- The bootstrap task remains as traceability for environment setup and spec completion.
- A separate task tracks the existing Codex OTEL logs ingestion code change.
- Local runtime verification found that first source dev startup needs `pnpm --filter worker run build` before `pnpm run dev` when `worker/dist` has been cleaned; this is documented in `docs/deployment.md`.
