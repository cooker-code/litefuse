# Design

## Scope

The ingestion filter belongs in `packages/shared/src/server/otel`, where raw
OTel spans are converted into ingestion events before `events_full` writes. The
read path may still hide historical rows, but the primary fix should stop
storing future Codex Desktop control-plane spans.

## Filtering Predicate

Drop a span when all of these are true:

- The resource/scope identifies Codex native/Desktop telemetry.
- The span name is one of the known control-plane RPC names:
  `account/read`, `plugins_for_config`, `app/list`,
  `permissionProfile/list`, `config/read`, `thread/list`,
  `thread/metadata/update`, `get_model_info`.
- The span has no source-provided input/output after normal extraction.
- The span is not an error span and does not include exception/error events.

Keep the span when any of these is true:

- It is an agent-semantic Codex span such as `codex.user_prompt`, `turn/start`,
  `run_sampling_request`, `send_raw_response_items`, or tool/command handling.
- Input or output is present.
- Status is error, HTTP status is 4xx/5xx, or span events include an exception
  or error marker.

## Historical Cleanup

Use TablePro MCP against `litefuse-doris` for Doris queries. The delete must use
the same conservative predicate:

- `project_id = 'cmqqjxc3t0006zg06sphv0scq'`
- `service_name` / resource identity identifies Codex native/Desktop telemetry
  where available.
- `name` is in the control-plane span list.
- `input IS NULL` and `output IS NULL`
- status/error metadata does not indicate failure.

Before deletion, collect counts by name and a small sample of trace/span ids.
After deletion, rerun the count and a semantic-span count for `codex.user_prompt`
or other retained rows.

## Compatibility

This is intentionally lossy for low-value Codex Desktop internals. It should
not affect trace list semantics for rows that contain user prompt, assistant
output, tool calls, model calls, or errors.
