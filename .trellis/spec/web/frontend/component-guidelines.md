# Web Component Guidelines

## Local Pattern

Use existing feature and shared components before adding new primitives. Good reference areas:

- `web/src/features/datasets/components/**`
- `web/src/features/scores/components/**`
- `web/src/features/prompts/components/**`
- `web/src/components/**`

## Props And Types

- Define props near the component unless the shape is shared across files.
- Use domain types from `@langfuse/shared` only when they are frontend-safe.
- Keep server-only types out of browser components.

## Composition

- Feature-specific composition belongs in feature folders.
- Reusable controls belong in `web/src/components/**`.
- Do not duplicate table, filter, dialog, or navigation patterns without searching existing features first.

## Styling

Follow existing Tailwind/Radix/shadcn-style conventions in the surrounding component. Do not introduce a new styling system for a single feature.

## Accessibility

Use existing Radix primitives for dialogs, popovers, menus, tabs, switches, and tooltips. When adding buttons or icon-only controls, preserve accessible labels.
