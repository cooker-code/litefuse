# Remove Codex Desktop ingestion design

## Boundary

This task removes the Codex Desktop collection path, not the generic OTel API.

Keep:

- `web/src/pages/api/public/otel/v1/logs/index.ts` and `/traces/index.ts` as generic OTel endpoints.
- Claude Code prompt log conversion and raw API body conversion.
- Claude Code native span input/output mapping.
- Hermes behavior, which currently uses its own Langfuse SDK/plugin path.

Remove or block:

- Active Codex user config that exports logs/traces to Litefuse.
- Active Codex hook that syncs sessions or backfills Codex output to Litefuse.
- Codex-specific log event conversion.
- Native Codex OTel spans at ingestion time.
- Codex output fallback script and smoke-test paths that deliberately generate Codex Litefuse data.

## Data Flow

Before:

```text
Codex Desktop -> ~/.codex [otel] exporter -> Litefuse OTel logs/traces -> converter/processor -> events_full -> UI
Codex Stop hook -> langfuse_hook.py -> session sync/output fallback -> events_full/Postgres -> UI
```

After:

```text
Codex Desktop -> no active Litefuse exporter
Codex Stop hook -> no Litefuse hook
Residual Codex OTLP payload -> Litefuse processor drops Codex native spans/log converter ignores codex.* events
Claude Code / generic OTel -> existing ingestion path remains active
```

## Compatibility

- Existing historical Codex rows can remain visible until separately purged or aged out. This task prevents new Codex ingestion.
- The generic OTel logs endpoint still returns `converted = 0` for unsupported sources instead of failing.
- Dropping Codex native spans is intentionally source-based (`service.name` or scope name contains `codex`) rather than name-list based, because the user decided to abandon the integration rather than maintain a control-plane allow/deny list.

## Rollback

- Restore `~/.codex/config.toml` from the timestamped backup if local Codex OTel export is intentionally re-enabled later.
- Restore `~/.codex/hooks.json` from the timestamped backup if the old Langfuse Stop hook is intentionally re-enabled later.
- Revert the converter/processor changes if Codex collection is reintroduced with a new, explicit product decision.
