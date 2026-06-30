# Implement Plan

1. Read project/backend guidance for OTel ingestion changes.
2. Locate the raw span ingestion path and existing Codex-specific helpers.
3. Add a shared Codex control-plane predicate near the OTel processor or shared
   trace ordering helpers.
4. Skip eligible control-plane spans before creating ingestion events.
5. Add targeted regression tests:
   - control-plane span without IO/error is dropped.
   - control-plane span with error is retained.
   - `codex.user_prompt` / semantic span remains retained.
6. Update `.trellis/spec/shared/backend/otel-ingestion.md`.
7. Run targeted tests and TypeScript/lint checks for touched files.
8. Use TablePro MCP to count historical candidates in Doris.
9. Delete approved historical candidates and verify remaining rows.
10. Record validation evidence in `validation.md`.

## Validation Commands

- Targeted server test for OTel mapping / processor behavior.
- Touched-file lint or package lint, depending on changed files.
- `python3 ./.trellis/scripts/task.py validate 06-27-06-27-filter-codex-control-spans`

## Rollback

- Revert the ingestion filter patch.
- Historical deletes are destructive; rollback requires re-ingestion from source
  traces if those internal rows are needed again.
