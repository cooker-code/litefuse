# Filter Codex Desktop control spans

## Goal

Reduce noisy Codex Desktop control-plane telemetry in Litefuse by preventing
non-actionable internal spans from being stored as normal agent trace
observations, and clean existing historical rows after confirming the delete
scope.

## Requirements

- Filter only Codex native/Desktop control-plane spans. Do not affect Claude
  Code, Hermes, application SDK traces, or generic OpenTelemetry traffic.
- Drop control-plane spans such as `account/read`, `plugins_for_config`,
  `app/list`, `permissionProfile/list`, `config/read`, `thread/list`,
  `thread/metadata/update`, and `get_model_info` when they have no useful
  agent input/output and no error signal.
- Keep agent-semantic Codex spans, including `codex.user_prompt`, `turn/start`,
  model request spans, response item spans, and tool/command spans.
- Keep any normally-filtered control-plane span if it has source-provided
  input/output, error status, exception events, or otherwise indicates a failed
  operation that is useful for debugging.
- Historical data cleanup is allowed for the same control-plane span set, but
  must be preceded by a count/sample query and must not delete rows with
  input/output or error signals.
- Document the filter rule in the OTel ingestion spec so future trace mapping
  changes keep the same boundary.

## Acceptance Criteria

- [ ] New OTel ingestion no longer writes eligible Codex control-plane spans.
- [ ] Regression tests prove normal control-plane spans are dropped while
  error/control-plane spans and semantic Codex spans are retained.
- [ ] Historical `events_full` rows matching the approved safe-delete predicate
  are deleted from the local test Doris after count/sample confirmation.
- [ ] Post-cleanup query shows the targeted safe-delete rows are gone and
  semantic Codex rows remain.
- [ ] Targeted lint/type/test checks pass or any blocker is recorded with exact
  command output.

## Notes

- User explicitly approved deleting historical data for these control-plane
  rows.
