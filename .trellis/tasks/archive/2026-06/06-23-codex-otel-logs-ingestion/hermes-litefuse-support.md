# Hermes Litefuse Support Process

## Purpose

Record the concrete local steps used to make Hermes sessions visible in Litefuse.

This is separate from the OTLP logs converter work:

- Claude Code and Codex send OTLP signals to Litefuse.
- Hermes uses its bundled `observability/langfuse` plugin, which writes through the Langfuse Python SDK.

## Initial Finding

Hermes was saving local sessions, but not sending traces to Litefuse.

Verified facts:

- `hermes plugins list --plain` showed bundled `langfuse` as enabled.
- `~/.hermes/.env` contained `HERMES_LANGFUSE_*` values.
- `~/.hermes/hermes-agent/venv/bin/python -c "import langfuse"` failed with `ModuleNotFoundError`.
- Litefuse Doris had zero Hermes-tagged rows before the fix.
- The Hermes plugin code treats missing SDK or missing credentials as inert hooks.

## Fix Steps

Install the Langfuse SDK into Hermes' own virtual environment:

```bash
/Users/blank/.hermes/hermes-agent/venv/bin/python -m pip install langfuse
```

Verify the plugin can import the SDK API it uses:

```bash
/Users/blank/.hermes/hermes-agent/venv/bin/python -c "from langfuse import Langfuse, propagate_attributes; import langfuse; print(getattr(langfuse, '__version__', 'unknown'))"
```

Observed result:

```text
4.12.0
```

Restart Hermes gateway so the plugin initializes after the dependency exists:

```bash
hermes gateway restart
```

Observed result:

```text
Service restarted
```

Run a minimal Hermes smoke:

```bash
hermes -z '只回复 OK'
```

Observed result:

```text
OK
```

## Litefuse Verification

Query Litefuse using the Hermes public key to identify the project, then inspect Doris `events_full` for Hermes tags.

Observed result after the smoke:

| Field             | Value                                     |
| ----------------- | ----------------------------------------- |
| projectId         | `cmqqjxc3t0006zg06sphv0scq`               |
| projectName       | `codex`                                   |
| Hermes root trace | `trace_name = "Hermes turn"`              |
| tags              | `["hermes", "langfuse"]`                  |
| start_time        | `2026-06-26T03:05:20.359Z`                |
| child generation  | `name = "LLM call 1"`                     |
| input/output      | present on both root chain and generation |

Trace detail:

```text
trace_id=02ffa576372568af4dac9e38f9b3c9e1
CHAIN      Hermes turn   has_input=1 has_output=1
GENERATION LLM call 1    has_input=1 has_output=1
```

## Troubleshooting Checklist

If Hermes disappears from Litefuse again, verify in this order:

1. `hermes plugins list --plain | rg -i 'langfuse|observability'`
2. `/Users/blank/.hermes/hermes-agent/venv/bin/python -c "from langfuse import Langfuse, propagate_attributes"`
3. `rg '^HERMES_LANGFUSE' /Users/blank/.hermes/.env | sed -E 's/(=).*/=REDACTED/'`
4. `hermes gateway restart`
5. `hermes -z '只回复 OK'`
6. Doris `events_full` query for `ARRAY_CONTAINS(tags, 'hermes')`

Do not judge Hermes support only from `~/.agents/state/hermes/*.md`; that path proves local session saving, not Litefuse ingestion.
