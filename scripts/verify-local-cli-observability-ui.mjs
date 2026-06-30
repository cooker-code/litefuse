#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
import mysql from "../packages/shared/node_modules/mysql2/promise.js";

const requireFromWeb = createRequire(
  new URL("../web/package.json", import.meta.url),
);
const { chromium } = requireFromWeb("@playwright/test");

const DEFAULT_BASE_URL = "http://localhost:3000";
const DEFAULT_SINCE_MINUTES = 240;
const DEFAULT_CHROME_PATH =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function usage() {
  console.log(`Usage: scripts/verify-local-cli-observability-ui.mjs --test-id ID --expect TEXT [options]

Options:
  --test-id ID          Test id to locate in Doris events_full.
  --expect TEXT         Text that must be visible in the trace UI.
  --node-name NAME      Preferred observation name to open/click.
  --base-url URL        Litefuse base URL. Default: ${DEFAULT_BASE_URL}
  --since-minutes N     Doris lookback window. Default: ${DEFAULT_SINCE_MINUTES}
  --screenshot PATH     Screenshot path. Default: /tmp/litefuse-ui-<test-id>.png
  --chrome-path PATH    Chrome executable path. Default: ${DEFAULT_CHROME_PATH}
  --page PAGE           UI page to verify: trace or session. Default: trace
  --click-node          Click the first visible node name after opening the URL.
  --skip-postgres-session-check
                        Skip the Postgres trace_sessions existence check for --page session.
  --json                Print JSON only.
  -h, --help            Show this help.
`);
}

function parseArgs(argv) {
  const args = {
    testId: "",
    expect: "",
    nodeName: "",
    baseUrl: DEFAULT_BASE_URL,
    sinceMinutes: DEFAULT_SINCE_MINUTES,
    screenshot: "",
    chromePath: DEFAULT_CHROME_PATH,
    page: "trace",
    clickNode: false,
    skipPostgresSessionCheck: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--test-id") {
      args.testId = argv[++i] ?? "";
    } else if (arg.startsWith("--test-id=")) {
      args.testId = arg.slice("--test-id=".length);
    } else if (arg === "--expect") {
      args.expect = argv[++i] ?? "";
    } else if (arg.startsWith("--expect=")) {
      args.expect = arg.slice("--expect=".length);
    } else if (arg === "--node-name") {
      args.nodeName = argv[++i] ?? "";
    } else if (arg.startsWith("--node-name=")) {
      args.nodeName = arg.slice("--node-name=".length);
    } else if (arg === "--base-url") {
      args.baseUrl = argv[++i] ?? "";
    } else if (arg.startsWith("--base-url=")) {
      args.baseUrl = arg.slice("--base-url=".length);
    } else if (arg === "--since-minutes") {
      args.sinceMinutes = Number(argv[++i]);
    } else if (arg.startsWith("--since-minutes=")) {
      args.sinceMinutes = Number(arg.slice("--since-minutes=".length));
    } else if (arg === "--screenshot") {
      args.screenshot = argv[++i] ?? "";
    } else if (arg.startsWith("--screenshot=")) {
      args.screenshot = arg.slice("--screenshot=".length);
    } else if (arg === "--chrome-path") {
      args.chromePath = argv[++i] ?? "";
    } else if (arg.startsWith("--chrome-path=")) {
      args.chromePath = arg.slice("--chrome-path=".length);
    } else if (arg === "--page") {
      args.page = argv[++i] ?? "";
    } else if (arg.startsWith("--page=")) {
      args.page = arg.slice("--page=".length);
    } else if (arg === "--click-node") {
      args.clickNode = true;
    } else if (arg === "--skip-postgres-session-check") {
      args.skipPostgresSessionCheck = true;
    } else if (arg === "--json") {
      args.json = true;
    } else if (arg === "-h" || arg === "--help") {
      usage();
      process.exit(0);
    } else {
      throw new Error(`unknown option: ${arg}`);
    }
  }

  if (!args.testId) throw new Error("--test-id is required");
  if (!args.expect) throw new Error("--expect is required");
  if (!["trace", "session"].includes(args.page)) {
    throw new Error("--page must be trace or session");
  }
  if (!Number.isFinite(args.sinceMinutes) || args.sinceMinutes < 1) {
    throw new Error("--since-minutes must be a positive number");
  }

  if (!args.screenshot) {
    args.screenshot = `/tmp/litefuse-ui-${args.testId.replace(
      /[^A-Za-z0-9_.-]/g,
      "_",
    )}.png`;
  }

  return args;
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

async function createDorisConnection() {
  const env = { ...loadDotEnv(".env"), ...process.env };
  const host = new URL(env.DORIS_FE_HTTP_URL || "http://10.128.9.197:8040")
    .hostname;

  return mysql.createConnection({
    host,
    port: Number(env.DORIS_FE_QUERY_PORT || 9030),
    user: env.DORIS_USER,
    password: env.DORIS_PASSWORD,
    database: env.DORIS_DB,
    timezone: "Z",
  });
}

function rowContains(row, text) {
  const haystack = [
    row.input_s,
    row.output_s,
    row.metadata_values_s,
    row.tags_s,
    row.name,
  ]
    .filter(Boolean)
    .join("\n");
  return haystack.includes(text);
}

async function findObservation({ testId, expect, nodeName, sinceMinutes }) {
  const connection = await createDorisConnection();
  try {
    const like = `%${testId}%`;
    const [rows] = await connection.execute(
      `
        SELECT
          project_id,
          trace_id,
          span_id,
          parent_span_id,
          name,
          type,
          service_name,
          session_id,
          environment,
          start_time,
          event_ts,
          LEFT(CAST(input AS STRING), 2000) AS input_s,
          LEFT(CAST(output AS STRING), 2000) AS output_s,
          LEFT(CAST(metadata_values AS STRING), 2000) AS metadata_values_s,
          LEFT(CAST(tags AS STRING), 1000) AS tags_s
        FROM events_full
        WHERE COALESCE(event_ts, start_time) >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${Math.floor(
          sinceMinutes,
        )} MINUTE)
          AND is_deleted = 0
          AND (
            CAST(input AS STRING) LIKE ?
            OR CAST(output AS STRING) LIKE ?
            OR CAST(metadata_values AS STRING) LIKE ?
            OR CAST(tags AS STRING) LIKE ?
            OR session_id LIKE ?
            OR name LIKE ?
          )
        ORDER BY start_time DESC, event_ts DESC
        LIMIT 200
      `,
      [like, like, like, like, like, like],
    );

    const candidates = rows
      .filter(
        (row) =>
          (!nodeName || row.name === nodeName) && rowContains(row, expect),
      )
      .sort((a, b) => {
        const aTool = a.type === "TOOL" ? 0 : 1;
        const bTool = b.type === "TOOL" ? 0 : 1;
        if (aTool !== bTool) return aTool - bTool;
        return String(b.start_time).localeCompare(String(a.start_time));
      });

    const selected =
      candidates[0] ?? rows.find((row) => rowContains(row, expect));
    if (!selected) {
      return { selected: null, rowCount: rows.length, candidates: [] };
    }

    const [traceRows] = await connection.execute(
      `
        SELECT
          MIN(start_time) AS min_start,
          MAX_BY(IF(session_id IS NOT NULL AND session_id != '', session_id, NULL), event_ts) AS trace_session_id
        FROM events_full
        WHERE trace_id = ? AND is_deleted = 0
      `,
      [selected.trace_id],
    );

    return {
      selected: {
        ...selected,
        session_id:
          selected.session_id && String(selected.session_id).length > 0
            ? selected.session_id
            : traceRows[0]?.trace_session_id,
        trace_start: traceRows[0]?.min_start ?? selected.start_time,
      },
      rowCount: rows.length,
      candidates: candidates.slice(0, 10),
    };
  } finally {
    await connection.end();
  }
}

async function findPostgresTraceSession({ projectId, sessionId }) {
  const env = { ...loadDotEnv(".env"), ...process.env };
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for Postgres session check");
  }

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL,
      },
    },
  });

  try {
    return await prisma.traceSession.findUnique({
      where: {
        id_projectId: {
          id: sessionId,
          projectId,
        },
      },
      select: {
        id: true,
        projectId: true,
        environment: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

function decryptChromeCookieValue(row, key) {
  const encrypted = Buffer.from(row.encrypted_hex, "hex");
  const iv = Buffer.alloc(16, " ");
  const decipher = crypto.createDecipheriv("aes-128-cbc", key, iv);
  const plain = Buffer.concat([
    decipher.update(encrypted.subarray(3)),
    decipher.final(),
  ]);
  const expectedHostHash = crypto
    .createHash("sha256")
    .update(row.host_key)
    .digest();
  const valueBytes = plain.subarray(0, 32).equals(expectedHostHash)
    ? plain.subarray(32)
    : plain;
  return valueBytes.toString("utf8");
}

function loadChromeSessionCookies(baseUrl) {
  const parsedBaseUrl = new URL(baseUrl);
  const cookieDb = `${process.env.HOME}/Library/Application Support/Google/Chrome/Default/Cookies`;
  const rows = JSON.parse(
    execFileSync(
      "sqlite3",
      [
        "-json",
        cookieDb,
        "select host_key, name, is_secure, is_httponly, hex(encrypted_value) as encrypted_hex from cookies where host_key in ('localhost','127.0.0.1') and name like 'next-auth.session-token%';",
      ],
      { encoding: "utf8" },
    ) || "[]",
  );
  if (rows.length === 0) {
    throw new Error("No localhost next-auth session cookies found in Chrome");
  }

  const password = execFileSync(
    "security",
    [
      "find-generic-password",
      "-w",
      "-s",
      "Chrome Safe Storage",
      "-a",
      "Chrome",
    ],
    { encoding: "utf8" },
  ).trim();
  const key = crypto.pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");
  const protocol = parsedBaseUrl.protocol;
  const port = parsedBaseUrl.port ? `:${parsedBaseUrl.port}` : "";

  return rows.map((row) => ({
    name: row.name,
    value: decryptChromeCookieValue(row, key),
    url: `${protocol}//${row.host_key}${port}`,
    httpOnly: Boolean(row.is_httponly),
    secure: Boolean(row.is_secure),
  }));
}

function excerptAround(text, term) {
  const index = text.indexOf(term);
  if (index < 0) return "";
  return text.slice(
    Math.max(0, index - 700),
    Math.min(text.length, index + term.length + 1500),
  );
}

async function getBodyText(page) {
  return page.locator("body").innerText({ timeout: 15000 });
}

async function revealExpectedText(page, expectedText) {
  if ((await getBodyText(page)).includes(expectedText)) {
    return;
  }

  const jsonControls = page.getByText("JSON", { exact: true });
  for (let i = (await jsonControls.count()) - 1; i >= 0; i -= 1) {
    const control = jsonControls.nth(i);
    const visible = await control.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }

    await control.click().catch(() => {});
    await page.waitForTimeout(700);
    if ((await getBodyText(page)).includes(expectedText)) {
      return;
    }
  }
}

async function verifyUi(args, selected) {
  const traceStart =
    selected.trace_start instanceof Date
      ? selected.trace_start.toISOString()
      : String(selected.trace_start);
  const timestamp = encodeURIComponent(traceStart);
  const base = args.baseUrl.replace(/\/$/, "");
  const url =
    args.page === "session"
      ? `${base}/project/${selected.project_id}/sessions/${encodeURIComponent(
          selected.session_id,
        )}`
      : `${base}/project/${selected.project_id}/traces/${selected.trace_id}?timestamp=${timestamp}&observation=${selected.span_id}`;
  const cookies = loadChromeSessionCookies(args.baseUrl);
  const browser = await chromium.launch({
    headless: true,
    executablePath: args.chromePath,
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1100 },
    });
    await context.addCookies(cookies);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page
      .waitForLoadState("networkidle", { timeout: 60000 })
      .catch(() => {});
    await page.waitForTimeout(8000);

    if (args.clickNode && args.nodeName) {
      const locator = page.getByText(args.nodeName, { exact: true });
      for (let i = (await locator.count()) - 1; i >= 0; i -= 1) {
        const visible = await locator
          .nth(i)
          .isVisible()
          .catch(() => false);
        const box = await locator
          .nth(i)
          .boundingBox()
          .catch(() => null);
        if (visible && box) {
          await locator
            .nth(i)
            .click()
            .catch(() => {});
          await page.waitForTimeout(2000);
          break;
        }
      }
    }

    await page
      .waitForFunction(
        (expectedText) => document.body.innerText.includes(expectedText),
        args.expect,
        { timeout: args.page === "session" ? 30000 : 10000 },
      )
      .catch(() => {});
    await revealExpectedText(page, args.expect);

    const bodyText = await getBodyText(page);
    await page.screenshot({ path: args.screenshot, fullPage: true });

    return {
      url: page.url(),
      screenshot: args.screenshot,
      hasUnauthorized: bodyText.includes("You do not have access"),
      hasNotFound: bodyText.includes("Session not found"),
      hasExpectedText: bodyText.includes(args.expect),
      hasNodeName:
        !args.nodeName ||
        args.page === "session" ||
        bodyText.includes(args.nodeName),
      selectedNodeNameVisible: args.nodeName
        ? bodyText.includes(args.nodeName)
        : true,
      excerpt: excerptAround(bodyText, args.expect),
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const evidence = await findObservation(args);
  if (!evidence.selected) {
    throw new Error(
      `No Doris row found for test_id=${args.testId} expect=${args.expect}`,
    );
  }

  let postgresSession = null;
  if (args.page === "session") {
    if (!evidence.selected.session_id) {
      throw new Error(
        `No session_id found in Doris for test_id=${args.testId}`,
      );
    }

    if (!args.skipPostgresSessionCheck) {
      postgresSession = await findPostgresTraceSession({
        projectId: evidence.selected.project_id,
        sessionId: evidence.selected.session_id,
      });
    }
  }

  const ui = await verifyUi(args, evidence.selected);
  const result = {
    ok:
      ui.hasExpectedText &&
      ui.hasNodeName &&
      !ui.hasUnauthorized &&
      !ui.hasNotFound &&
      (args.page !== "session" ||
        args.skipPostgresSessionCheck ||
        Boolean(postgresSession)),
    test_id: args.testId,
    expected_text: args.expect,
    node_name: args.nodeName || null,
    page: args.page,
    selected_observation: {
      project_id: evidence.selected.project_id,
      trace_id: evidence.selected.trace_id,
      span_id: evidence.selected.span_id,
      session_id: evidence.selected.session_id,
      name: evidence.selected.name,
      type: evidence.selected.type,
      service_name: evidence.selected.service_name,
      trace_start: evidence.selected.trace_start,
    },
    postgres_session:
      args.page === "session"
        ? postgresSession
          ? {
              id: postgresSession.id,
              project_id: postgresSession.projectId,
              environment: postgresSession.environment,
              created_at: postgresSession.createdAt,
              updated_at: postgresSession.updatedAt,
            }
          : null
        : undefined,
    ui,
    doris_row_count: evidence.rowCount,
  };

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`UI verification: ${result.ok ? "passed" : "failed"}`);
    console.log(JSON.stringify(result, null, 2));
  }

  if (!result.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
