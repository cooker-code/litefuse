# Web State Management

## Local State

Use component state for local UI-only interaction. If transitions depend on action-like values, prefer one reducer over scattered `if` blocks.

## Server State

Use existing tRPC / React Query patterns. Server state should be invalidated through the existing query utilities for the feature.

## Contexts

Feature contexts live under `web/src/features/<feature>/contexts/**` when several components in that feature need the same state.

Examples:

- `web/src/features/datasets/contexts/**`
- `web/src/features/scores/contexts/**`
- `web/src/features/comments/contexts/**`

## URL State

Follow existing query-param handling in the feature. Do not invent a second representation of the same filter or pagination state.
