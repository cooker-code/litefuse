# Validation

## Code verification

- `packages/shared`: `./node_modules/.bin/tsc --noEmit --incremental --tsBuildInfoFile .tsbuildinfo`
  - Result: passed.
- `packages/shared`: `./node_modules/.bin/eslint src/server/otel/OtelIngestionProcessor.ts src/server/otel/codexSpanSemantics.ts src/server/repositories/trace-representative-order.ts --max-warnings 0`
  - Result: passed after formatting.
- `web`: `./node_modules/.bin/dotenv -e ../.env -- ./node_modules/.bin/eslint src/__tests__/server/api/otel/otelMapping.servertest.ts --max-warnings 0`
  - Result: passed after formatting.
- `web`: `NODE_OPTIONS='--no-experimental-require-module' ./node_modules/.bin/dotenv -e ../.env.test -e ../.env -- ./node_modules/.bin/jest --config ./jest.config.mjs --selectProjects server --runTestsByPath src/__tests__/server/api/otel/otelMapping.servertest.ts --verbose --runInBand`
  - Result: passed, 201 passed, 1 skipped.
  - Note: the test suite logs existing warning-path assertions for malformed span counting and invalid timestamps.

## Doris history check

Connection:

- TablePro `litefuse-doris`
- Connection UUID: `1DEFF15B-276F-4141-95FA-A34BF47C562F`
- Database: `litefuse`
- Status: connected.

Schema check:

- `DESCRIBE events_full`
- Confirmed required columns: `project_id`, `trace_id`, `span_id`, `name`, `level`, `status_message`, `input`, `output`, `source`, `service_name`, `scope_name`, `is_deleted`, `event_ts`.

Requested trace lookup:

- `trace_id = '3a2977cdc67e1725606cb7d4aaaaa28f'`
- Result: 0 rows in current `litefuse` Doris connection.

Historical deletion candidate count:

| name | row_count |
| --- | ---: |
| `config/read` | 15 |
| `plugins_for_config` | 10 |
| `get_model_info` | 4 |

Candidate constraints:

- `project_id = 'cmqqjxc3t0006zg06sphv0scq'`
- `source = 'otel'`
- `input IS NULL`
- `output IS NULL`
- `is_deleted = 0`
- `level != 'ERROR'`
- `status_message IS NULL OR status_message = ''`
- `service_name` or `scope_name` contains `codex`
- `name` in the Codex Desktop control-plane denylist.

Protection check:

| semantic name | row_count |
| --- | ---: |
| `send_raw_response_items` | 4 |
| `codex.user_prompt` | 1 |
| `turn/start` | 1 |

Deletion attempt:

```sql
DELETE FROM events_full
WHERE project_id = 'cmqqjxc3t0006zg06sphv0scq'
  AND source = 'otel'
  AND name IN ('account/read','plugins_for_config','app/list','permissionProfile/list','config/read','thread/list','thread/metadata/update','get_model_info')
  AND input IS NULL
  AND output IS NULL
  AND is_deleted = 0
  AND level != 'ERROR'
  AND (status_message IS NULL OR status_message = '')
  AND (
    lower(service_name) LIKE '%codex%'
    OR lower(scope_name) LIKE '%codex%'
  );
```

Result:

- Blocked by TablePro policy: `Forbidden: 连接对外部客户端为只读`.
- No historical rows were deleted through this agent session.
- Post-attempt candidate count remains: 29 rows.

## Residual risk

- New ingestion will filter matching control-plane spans before storage.
- Historical cleanup still needs a write-enabled TablePro connection or manual execution by an operator with Doris write permission.
- Because the requested trace id is absent from the current Doris connection, UI verification for that exact trace remains pending.
