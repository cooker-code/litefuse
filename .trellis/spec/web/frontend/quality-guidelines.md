# Web Frontend Quality

## Standards

- Keep route files thin; move reusable logic into features.
- Keep components focused on rendering and local interaction.
- Use existing table/filter/navigation patterns before adding custom UI.
- Match nearby tests and naming conventions.

## Forbidden Patterns

- Adding duplicate `src/app/**` routes for paths already served by `src/pages/**`.
- Reading raw database records directly in components.
- Copying API response parsing into multiple components instead of centralizing it in a hook or feature helper.
- Adding generated or build output to git.

## Review Checklist

- Does the feature live in the correct feature directory?
- Are server-only imports absent from browser code?
- Does the test type match the behavior under test?
- Are loading, empty, and error states covered when user-visible?
