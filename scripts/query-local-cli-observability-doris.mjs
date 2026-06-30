#!/usr/bin/env node

import fs from "node:fs";
import mysql from "../packages/shared/node_modules/mysql2/promise.js";

const DEFAULT_SINCE_MINUTES = 120;

function usage() {
  console.log(`Usage: scripts/query-local-cli-observability-doris.mjs [options] <test_id...>

Options:
  --test-id ID        Test id to search. May be repeated.
  --since-minutes N   Look back window by UTC event time. Default: ${DEFAULT_SINCE_MINUTES}
  --format FORMAT     markdown or json. Default: markdown
  -h, --help          Show this help
`);
}

function loadDotEnv(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;

  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }

  return values;
}

function parseArgs(argv) {
  const args = {
    sinceMinutes: DEFAULT_SINCE_MINUTES,
    format: "markdown",
    testIds: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--since-minutes") {
      args.sinceMinutes = Number(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--since-minutes=")) {
      args.sinceMinutes = Number(arg.slice("--since-minutes=".length));
    } else if (arg === "--test-id") {
      args.testIds.push(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--test-id=")) {
      args.testIds.push(arg.slice("--test-id=".length));
    } else if (arg === "--format") {
      args.format = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--format=")) {
      args.format = arg.slice("--format=".length);
    } else if (arg === "-h" || arg === "--help") {
      usage();
      process.exit(0);
    } else if (arg.startsWith("--")) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      args.testIds.push(arg);
    }
  }

  if (!Number.isFinite(args.sinceMinutes) || args.sinceMinutes < 1) {
    throw new Error("--since-minutes must be a positive number");
  }

  if (args.testIds.some((testId) => !testId || testId.startsWith("--"))) {
    throw new Error("--test-id requires a non-empty value");
  }

  if (!["markdown", "json"].includes(args.format)) {
    throw new Error("--format must be markdown or json");
  }

  return args;
}

function redact(value) {
  return String(value ?? "")
    .replace(
      /(Authorization\s*[:=]\s*Basic\s+)[A-Za-z0-9+/=]+/gi,
      "$1<redacted>",
    )
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "<redacted-secret>")
    .replace(/pk-lf-[A-Za-z0-9_-]{8,}/g, "<redacted-public-key>")
    .replace(
      /([A-Z0-9_]*(SECRET|TOKEN|PASSWORD|AUTH|API_KEY|KEY)[A-Z0-9_]*=)[^\s]+/gi,
      "$1<redacted>",
    );
}

function mdCell(value, max = 220) {
  const text = redact(value).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
  return text.length > max ? `${text.slice(0, max - 1)}...` : text;
}

function toolFromTestId(testId) {
  const match = testId.match(/^lf-cli-obs-(.+)-\d{8}T\d{6}Z$/);
  return match?.[1] ?? "unknown";
}

function hasValue(value) {
  if (value === null || value === undefined) return false;
  const text = String(value).trim();
  return text.length > 0 && text !== "null";
}

function summarize(testId, rows) {
  const traceIds = [
    ...new Set(rows.map((row) => row.trace_id).filter(Boolean)),
  ];
  const rootRows = rows.filter(
    (row) => (row.parent_span_id ?? "") === "",
  ).length;
  const inputRows = rows.filter((row) => hasValue(row.input_s));
  const outputRows = rows.filter((row) => hasValue(row.output_s));
  const statusRows = rows.filter(
    (row) =>
      String(row.level ?? "").toUpperCase() === "ERROR" ||
      hasValue(row.status_message),
  );
  const promptRows = rows.filter((row) =>
    String(row.input_s ?? "").includes(testId),
  );
  const metadataRows = rows.filter((row) =>
    String(row.metadata_values_s ?? "").includes(testId),
  );
  const sampleRows = rows.slice(0, 3).map((row) => ({
    start_time_date: row.start_time_date,
    start_time: row.start_time,
    event_ts: row.event_ts,
    trace_id: row.trace_id,
    span_id: row.span_id,
    parent_span_id: row.parent_span_id,
    name: row.name,
    type: row.type,
    level: row.level,
    status_message: row.status_message,
    input: row.input_s,
    output: row.output_s,
    service_name: row.service_name,
    environment: row.environment,
  }));

  let conclusion = "events_full hit";
  if (rows.length === 0) {
    conclusion = "no events_full row in lookback window";
  } else if (inputRows.length === 0 && outputRows.length === 0) {
    conclusion = "rows found but input/output are empty";
  } else if (inputRows.length > 0 && outputRows.length === 0) {
    conclusion = "input present; output empty";
  } else if (inputRows.length === 0 && outputRows.length > 0) {
    conclusion = "output present; input empty";
  } else {
    conclusion = "input/output present";
  }

  return {
    tool: toolFromTestId(testId),
    test_id: testId,
    row_count: rows.length,
    trace_ids: traceIds,
    root_row_count: rootRows,
    input_non_empty: inputRows.length > 0,
    output_non_empty: outputRows.length > 0,
    status_or_error_non_empty: statusRows.length > 0,
    prompt_non_empty: promptRows.length > 0,
    metadata_contains_test_id: metadataRows.length > 0,
    sample_rows: sampleRows,
    conclusion,
  };
}

async function queryEvidence(connection, testId, sinceMinutes) {
  const like = `%${testId}%`;
  const sql = `
    SELECT
      project_id,
      trace_id,
      span_id,
      parent_span_id,
      name,
      type,
      environment,
      service_name,
      scope_name,
      session_id,
      prompt_name,
      prompt_version,
      provided_model_name,
      level,
      status_message,
      start_time_date,
      start_time,
      event_ts,
      LEFT(CAST(input AS STRING), 800) AS input_s,
      LEFT(CAST(output AS STRING), 800) AS output_s,
      LEFT(CAST(metadata_values AS STRING), 800) AS metadata_values_s,
      LEFT(CAST(tags AS STRING), 400) AS tags_s
    FROM events_full
    WHERE COALESCE(event_ts, start_time) >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${Math.floor(sinceMinutes)} MINUTE)
      AND is_deleted = 0
      AND (
        CAST(input AS STRING) LIKE ?
        OR CAST(output AS STRING) LIKE ?
        OR CAST(metadata_values AS STRING) LIKE ?
        OR CAST(tags AS STRING) LIKE ?
        OR trace_id = ?
        OR span_id = ?
        OR session_id LIKE ?
        OR name LIKE ?
      )
    ORDER BY start_time DESC
    LIMIT 50
  `;

  const [rows] = await connection.execute(sql, [
    like,
    like,
    like,
    like,
    testId,
    testId,
    like,
    like,
  ]);
  return rows;
}

function renderMarkdown(results, sinceMinutes) {
  const lines = [];
  lines.push(
    `Lookback: last \`${sinceMinutes}\` minutes from Doris \`events_full\`, using UTC event time \`COALESCE(event_ts, start_time)\`.`,
  );
  lines.push("");
  lines.push(
    "| Tool | test_id | rows | traces | root rows | input non-empty | output non-empty | status/error | prompt/test_id in input | metadata has test_id | conclusion |",
  );
  lines.push(
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const result of results) {
    lines.push(
      `| ${mdCell(result.tool)} | \`${mdCell(result.test_id)}\` | ${result.row_count} | ${mdCell(result.trace_ids.join(", "))} | ${result.root_row_count} | ${result.input_non_empty ? "yes" : "no"} | ${result.output_non_empty ? "yes" : "no"} | ${result.status_or_error_non_empty ? "yes" : "no"} | ${result.prompt_non_empty ? "yes" : "no"} | ${result.metadata_contains_test_id ? "yes" : "no"} | ${mdCell(result.conclusion)} |`,
    );
  }

  lines.push("");
  lines.push("Representative rows:");
  for (const result of results) {
    lines.push("");
    lines.push(`- \`${result.test_id}\`:`);
    if (result.sample_rows.length === 0) {
      lines.push("  - no rows");
      continue;
    }
    for (const row of result.sample_rows) {
      lines.push(
        `  - start=${mdCell(row.start_time)} event=${mdCell(row.event_ts)} \`${mdCell(row.trace_id, 80)}\` / \`${mdCell(row.span_id, 80)}\` ${mdCell(row.name)} ${mdCell(row.type)} level=${mdCell(row.level, 40)} status=${mdCell(row.status_message, 80)} input=${mdCell(row.input, 120)} output=${mdCell(row.output, 120)}`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.testIds.length === 0) {
    throw new Error("at least one test_id is required");
  }

  const env = { ...loadDotEnv(".env"), ...process.env };
  const feHttpUrl = env.DORIS_FE_HTTP_URL || "http://10.128.9.197:8040";
  const host = new URL(feHttpUrl).hostname;
  const port = Number(env.DORIS_FE_QUERY_PORT || 9030);
  const database = env.DORIS_DB || "litefuse";

  const connection = await mysql.createConnection({
    host,
    port,
    user: env.DORIS_USER || "root",
    password: env.DORIS_PASSWORD || "",
    database,
    connectTimeout: 5000,
    ssl: false,
    timezone: "+00:00",
  });

  try {
    const results = [];
    for (const testId of args.testIds) {
      const rows = await queryEvidence(connection, testId, args.sinceMinutes);
      results.push(summarize(testId, rows));
    }

    if (args.format === "json") {
      console.log(
        JSON.stringify({ sinceMinutes: args.sinceMinutes, results }, null, 2),
      );
    } else {
      process.stdout.write(renderMarkdown(results, args.sinceMinutes));
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(redact(error?.message || String(error)));
  process.exit(1);
});
