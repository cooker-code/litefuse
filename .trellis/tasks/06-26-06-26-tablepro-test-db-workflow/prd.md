# Document TablePro test database workflow

## Goal

Document the project-level convention for operating Litefuse test databases via
the configured TablePro MCP connections.

## Requirements

- Add the TablePro MCP workflow to root `AGENTS.md` because it applies across
  packages and local development/debugging workflows.
- Record that agents should discover saved connections with
  `mcp__tablepro.list_connections`, select by connection name, and connect
  before querying when needed.
- Record the three Litefuse test database connection names and IDs:
  `litefuse-doris`, `litefuse-pg`, and `litefuse-redis`.
- Record that normal `SELECT`, `INSERT`, `UPDATE`, and `DELETE` operations use
  `mcp__tablepro.execute_query`; destructive DDL uses
  `mcp__tablepro.confirm_destructive_operation`.
- Keep secrets out of docs. Do not record passwords.
- Require a small identity/count query before any data modification to avoid
  operating on the wrong saved connection.
- If TablePro MCP is unavailable, disconnected, failing, or lacks permission,
  agents must tell the user and wait for a usable TablePro connection instead
  of bypassing the workflow.
- Agents must not write ad hoc Node/Python/Shell scripts, temporary database
  clients, or other direct database access paths to operate test databases when
  TablePro MCP is unavailable.
- Agents must not fabricate test data. Verification data must come from the
  real test database, real ingestion/API paths, or real test records explicitly
  authorized by the user.

## Acceptance Criteria

- [x] Root `AGENTS.md` includes the TablePro MCP test database workflow.
- [x] The documented workflow includes connection discovery, connect-before-use,
      safe query execution, and destructive DDL handling.
- [x] The documented workflow includes the three Litefuse test connection names
      and IDs without any passwords.
- [x] The documented workflow requires explicit user notification when TablePro
      is unavailable and forbids ad hoc database scripts as a fallback.
- [x] The documented workflow forbids fabricated test data.
- [x] Verification confirms the expected text exists in `AGENTS.md`.

## Validation

- `rg -n "TablePro MCP|litefuse-doris|mcp__tablepro\\.list_connections|confirm_destructive_operation" AGENTS.md .trellis/tasks/06-26-06-26-tablepro-test-db-workflow/prd.md`
  - Result: passed; expected workflow and connection identifiers are present.
- `git diff --check -- AGENTS.md .trellis/tasks/06-26-06-26-tablepro-test-db-workflow/prd.md`
  - Result: passed.
- `python3 ./.trellis/scripts/task.py validate 06-26-06-26-tablepro-test-db-workflow`
  - Result: passed.

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
