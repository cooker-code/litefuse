# Fix Sessions environment display after metrics merge

## Goal

Ensure the Sessions table keeps the environment selected by the core filtered
query when asynchronous metrics are merged into the row data.

## Problem

The Sessions table first fetches filtered core rows, then fetches metrics by
session id. For sessions that contain traces from multiple environments, the
metrics query can return an arbitrary environment. The generic merge currently
lets metrics overwrite core row fields, so a row filtered through
`litefuse-local` can display `default`.

## Requirements

- Preserve core row fields when metrics are joined.
- Keep metrics-only fields such as cost, duration, usage, and scores available.
- Avoid changing Doris query semantics for this narrow display bug unless the
  merge-layer fix is insufficient.
- Add focused regression coverage for overlapping core and metrics fields.

## Acceptance Criteria

- [x] A core row environment is not overwritten by a metrics row environment.
- [x] Metrics fields still merge into the final row.
- [x] Targeted test for the join helper passes.
- [x] Web lint or a focused equivalent verification is attempted and recorded.

## Notes

- Root cause evidence: some recent sessions contain both `default` and
  `litefuse-local` trace environments.
- The core Sessions query applies the environment filter before grouping; the
  metrics query only receives session ids.
