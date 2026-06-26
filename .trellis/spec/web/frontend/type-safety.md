# Web Type Safety

## Type Definitions

Keep UI-only types near the component or feature. Shared domain and server contracts belong in `packages/shared` only when both `web` and `worker` or multiple server modules need them.

## Runtime Validation

Public API and server boundaries should use zod schemas. Existing public API route wrappers accept `querySchema` and `responseSchema`; use `z.any()` only when the route is intentionally passthrough or the contract is external binary payload.

## API Types

Do not hand-write frontend copies of server payload shapes. Use tRPC/public API types or shared domain types.

## Common Mistakes

- Casting raw payloads in multiple components.
- Exporting server-only shared modules into browser-safe paths.
- Treating generated client files as editable source.
