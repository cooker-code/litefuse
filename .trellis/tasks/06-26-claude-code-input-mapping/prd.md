# Fix Claude Code interaction input mapping

## Goal

Ensure Claude Code native `claude_code.interaction` spans preserve source
provided input/output content in Litefuse fields when the span carries prompt
text as `user_prompt` and, when available, model output as
`response.model_output`.

## Requirements

- Map Claude Code interaction span attribute `user_prompt` to Litefuse input
  during OTel span ingestion.
- Map Claude Code tracing attribute `response.model_output` to Litefuse output
  when Claude Code emits it. Do not synthesize output from token counts,
  durations, or stop reasons.
- Map Claude Code tool span `tool_name` to the tool observation display name.
- Map Claude Code tool body fields such as `tool_input` and `tool.output` span
  events to tool observation input/output when Claude Code emits them. Do not
  synthesize tool input/output from `tool_name`, `tool_use_id`, duration, or
  success flags.
- Keep existing generic OTel input extraction behavior unchanged for current
  supported frameworks.
- Keep the agent prompt log conversion path working for
  `claude_code.user_prompt` child generation rows.
- Add focused regression coverage for the native interaction span shape found
  in Doris/MinIO evidence.
- Because the reported symptom is visible in the UI, validation must include a
  UI-layer backtest. Processor and repository tests are partial evidence only.
- Validate Codex telemetry shape separately from Claude Code telemetry:
  enable the Codex trace exporter, restart Codex Desktop/app-server, generate a
  new Codex turn, and confirm whether Litefuse receives native trace spans or
  only prompt logs.
- Treat `codex.user_prompt` root-only rows as a source telemetry limitation
  until a fresh Codex trace-exporter sample proves child spans with
  `parent_span_id != ''` are emitted.
- Session-scoped trace lookup must not rely only on root rows. If a trace's
  session id appears on a child observation such as `codex.user_prompt`, the
  session table, session detail trace list, trace table, and trace repository
  lookup must still link the complete trace.
- Child-only traces must have a deterministic representative row so UI tables
  can display them even when the native root span row is absent.
- Codex trace collection is useful only when it supports agent-work replay:
  trace tables and trace detail reads must prefer semantic agent rows such as
  `codex.user_prompt`, command/tool/model spans, or rows with source-provided
  input/output over internal bookkeeping spans such as `persist_rollout_items`.
- Codex internal bookkeeping traces that have no semantic agent event and no
  source-provided input/output should not occupy the default trace list.

## Acceptance Criteria

- [x] `OtelIngestionProcessor.processToIngestionEvents` emits trace and
      observation events with input when a `claude_code.interaction` span has
      `user_prompt`.
- [x] `OtelIngestionProcessor.processToIngestionEvents` emits trace and
      observation events with output when a Claude Code tracing span has
      `response.model_output`.
- [x] The same span's `user_prompt`, `user_prompt_length`, and
      `response.model_output` attributes do not remain duplicated in the
      generic metadata attributes bag.
- [x] Claude Code tool observations use source-provided `tool_name` as their
      display name and can map source-provided `tool_input` / `tool.output`
      content into input/output.
- [x] Existing `codexLogConverter` Claude Code prompt-log tests still pass.
- [x] Run targeted server test(s) covering OTel conversion.
- [x] Codex trace exporter is validated end-to-end for a fresh Codex process:
      new `codex exec` data reaches `/api/public/otel/v1/traces`, Doris
      `events_full` has the fresh trace rows, and the task records that the
      same `trace_id` has child spans (`parent_span_id != ''`). Restart
      Desktop/app-server separately before expecting already-running Desktop
      sessions to use the new exporter config.
- [x] Fresh Codex trace-exporter sample disproves the root-only limitation for
      the new process: the smoke trace has child spans, so trace-table
      observation-level aggregation can populate from native Codex spans when
      trace export is enabled.
- [x] Session-scoped trace lookup resolves the effective session id from any
      event row in the trace, not only from `parent_span_id = ''` root rows.
- [x] Child-only traces are represented in sessions, trace tables, and
      repository lookup instead of being dropped by root-row filters.
- [x] UI-layer verification confirms the affected Codex session detail view
      renders the fixed trace list without `Failed to fetch` and shows the
      `codex.user_prompt` input for the smoke session.
- [x] Trace read aggregation keeps root trace identity fields while using
      semantic child rows for trace-level input/output when the root is an
      internal Codex bookkeeping span.
- [x] Trace table representatives prefer semantic agent names and suppress
      Codex internal persistence/auth traces that do not contain useful agent
      replay content.

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
