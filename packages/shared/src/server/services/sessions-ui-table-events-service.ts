import { OrderByState } from "../../interfaces/orderBy";
import { FilterState } from "../../types";
import { sessionColsForDoris } from "../tableMappings/mapSessionTable";
import { parseDorisUTCDateTimeFormat } from "../repositories/doris";
import { convertDateToAnalyticsDateTime } from "../repositories/analytics";
import { parseDorisStringArray } from "../utils/dorisArrays";

// Doris imports
import { queryDoris } from "../repositories";
import {
  createDorisFilterFromFilterState,
  getDorisProjectIdDefaultFilter,
} from "../queries/doris-sql/factory";
import { orderByToDorisSQL } from "../queries/doris-sql/orderby-factory";
import { DateTimeFilter as DorisDateTimeFilter } from "../queries/doris-sql/doris-filter";
import {
  traceRootPreferredOrderSql,
  traceSemanticDisplayOrderSql,
} from "../repositories/trace-representative-order";

type SessionEventsBaseReturnType = {
  session_id: string;
  max_timestamp: string;
  min_timestamp: string;
  trace_ids: string[];
  user_ids: string[];
  trace_count: number;
  trace_tags: string[];
  environment?: string;
};

type SessionScoreFields = {
  scores_avg?: Array<Array<[string, number]>>;
  score_categories?: Array<Array<string>>;
};

export type SessionEventsDataReturnType = SessionEventsBaseReturnType &
  SessionScoreFields;

export type SessionTraceFromEvents = {
  id: string;
  name: string | null;
  timestamp: Date;
  environment: string | null;
  userId: string | null;
};

const traceSessionIdsCte = `
  trace_session_ids AS (
    SELECT
      trace_id,
      project_id,
      MAX_BY(IF(session_id IS NOT NULL AND session_id != '', session_id, NULL), event_ts) AS session_id
    FROM events_full
    WHERE project_id = {projectId: String}
    GROUP BY trace_id, project_id
  )
`;

const traceRepresentativesCte = `
  trace_representatives AS (
    SELECT *
    FROM (
      SELECT
        t.trace_id,
        t.project_id,
        t.start_time,
        t.user_id,
        t.tags,
        t.environment,
        t.bookmarked,
        t.parent_span_id,
        t.trace_name,
        t.name,
        t.session_id,
        ROW_NUMBER() OVER (
          PARTITION BY t.trace_id, t.project_id
          ORDER BY
            ${traceRootPreferredOrderSql}
        ) AS rn
      FROM events_full t
      WHERE t.project_id = {projectId: String}
        AND t.is_deleted = 0
    ) ranked
    WHERE rn = 1
  )
`;

const traceDisplayRowsCte = `
  trace_display_rows AS (
    SELECT
      trace_id,
      project_id,
      name
    FROM (
      SELECT
        t.trace_id,
        t.project_id,
        t.name,
        ROW_NUMBER() OVER (
          PARTITION BY t.trace_id, t.project_id
          ORDER BY
            ${traceSemanticDisplayOrderSql}
        ) AS rn
      FROM events_full t
      WHERE t.project_id = {projectId: String}
        AND t.is_deleted = 0
    ) ranked
    WHERE rn = 1
  )
`;

export const getSessionTracesFromEvents = async (props: {
  projectId: string;
  sessionId: string;
}) => {
  const query = `
    WITH ${traceSessionIdsCte},
    ${traceRepresentativesCte},
    ${traceDisplayRowsCte}
    SELECT
      t.trace_id AS id,
      COALESCE(NULLIF(t.trace_name, ''), NULLIF(td.name, ''), t.name) AS name,
      t.start_time AS \`timestamp\`,
      t.environment,
      t.user_id
    FROM trace_representatives t
    LEFT JOIN trace_display_rows td
      ON td.project_id = t.project_id AND td.trace_id = t.trace_id
    LEFT JOIN trace_session_ids ts
      ON ts.project_id = t.project_id AND ts.trace_id = t.trace_id
    WHERE COALESCE(NULLIF(t.session_id, ''), ts.session_id) = {sessionId: String}
      AND t.project_id = {projectId: String}
    ORDER BY t.start_time ASC
  `;

  const rows = await queryDoris<{
    id: string;
    name: string | null;
    timestamp: string;
    environment: string | null;
    user_id: string | null;
  }>({
    query,
    params: {
      projectId: props.projectId,
      sessionId: props.sessionId,
    },
    tags: {
      feature: "tracing",
      type: "sessions-traces",
      projectId: props.projectId,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    timestamp: parseDorisUTCDateTimeFormat(row.timestamp),
    environment: row.environment,
    userId: row.user_id,
  }));
};

export const getSessionsTableCountFromEvents = async (props: {
  projectId: string;
  filter: FilterState;
  orderBy?: OrderByState;
  limit?: number;
  page?: number;
}) => {
  const rows = await getSessionsTableFromEventsGeneric<{ count: string }>({
    select: "count",
    projectId: props.projectId,
    filter: props.filter,
    orderBy: props.orderBy,
    limit: props.limit,
    page: props.page,
    tags: { kind: "count" },
  });

  return rows.length > 0 ? Number(rows[0].count) : 0;
};

export const getSessionsTableFromEvents = async (props: {
  projectId: string;
  filter: FilterState;
  orderBy?: OrderByState;
  limit?: number;
  page?: number;
}) => {
  const rows =
    await getSessionsTableFromEventsGeneric<SessionEventsDataReturnType>({
      select: "rows",
      projectId: props.projectId,
      filter: props.filter,
      orderBy: props.orderBy,
      limit: props.limit,
      page: props.page,
      tags: { kind: "list" },
    });

  // Doris returns ARRAY columns as JSON-encoded strings; normalize the
  // collect_set() outputs so downstream consumers can rely on the declared
  // string[] types (e.g. `.length`, `.filter`). See dorisArrays.ts.
  return rows.map((row) => ({
    ...row,
    trace_count: Number(row.trace_count),
    trace_ids: parseDorisStringArray(row.trace_ids),
    user_ids: parseDorisStringArray(row.user_ids),
    trace_tags: parseDorisStringArray(row.trace_tags),
  }));
};

export type FetchSessionsTableFromEventsProps = {
  select: "count" | "rows" | "metrics";
  projectId: string;
  filter: FilterState;
  searchQuery?: string;
  orderBy?: OrderByState;
  limit?: number;
  page?: number;
  tags?: Record<string, string>;
};

const getSessionsTableFromEventsGeneric = async <T>(
  props: FetchSessionsTableFromEventsProps,
) => {
  const { select, projectId, filter, orderBy, limit, page } = props;

  const { tracesFilter } = getDorisProjectIdDefaultFilter(projectId, {
    tracesPrefix: "t",
  });

  tracesFilter.push(
    ...createDorisFilterFromFilterState(filter, sessionColsForDoris),
  );

  const sessionFilters = tracesFilter;
  const sessionsFilterRes = sessionFilters.apply();

  const traceTimestampFilter = sessionFilters.find(
    (f) =>
      f.field === "min_timestamp" &&
      (f.operator === ">=" || f.operator === ">"),
  ) as DorisDateTimeFilter | undefined;

  // Build the base query with Doris SQL.
  let sqlSelect: string;
  switch (select) {
    case "count":
      sqlSelect = "count(DISTINCT t.session_id) as count";
      break;
    case "rows":
      sqlSelect = `
        t.session_id,
        max(t.start_time) as max_timestamp,
        min(t.start_time) as min_timestamp,
        collect_set(t.trace_id) AS trace_ids,
        collect_set(CASE WHEN t.user_id IS NOT NULL AND t.user_id != '' THEN t.user_id ELSE NULL END) AS user_ids,
        count(DISTINCT t.trace_id) as trace_count,
        -- Doris collect_set/collect_list don't accept ARRAY inputs directly
        -- (returns "unexpected type for collect"), so we collect_list to
        -- ARRAY<ARRAY>, flatten, then distinct.
        array_distinct(array_flatten(collect_list(t.tags))) AS trace_tags,
        any_value(t.environment) as environment
      `;
      break;
    default:
      throw new Error(`Unknown select type: ${select}`);
  }

  const traceTimestampFilterClause = traceTimestampFilter
    ? `AND t.start_time >= DATE_SUB({traceTimestamp: DateTime}, INTERVAL 2 DAY)`
    : "";

  const traceTimestampValue = traceTimestampFilter
    ? convertDateToAnalyticsDateTime(traceTimestampFilter.value)
    : null;

  const query = `
    WITH ${traceSessionIdsCte},
    ${traceRepresentativesCte},
    session_trace_roots AS (
      SELECT
        t.trace_id,
        t.project_id,
        t.start_time,
        t.user_id,
        t.tags,
        t.environment,
        t.bookmarked,
        t.parent_span_id,
        COALESCE(NULLIF(t.session_id, ''), ts.session_id) AS session_id
      FROM trace_representatives t
      LEFT JOIN trace_session_ids ts
        ON ts.project_id = t.project_id AND ts.trace_id = t.trace_id
      WHERE t.project_id = {projectId: String}
    )
    SELECT ${sqlSelect}
    FROM session_trace_roots t
    WHERE t.project_id = {projectId: String}
      AND t.session_id IS NOT NULL
      AND t.session_id != ''
      ${traceTimestampFilterClause}
      ${sessionsFilterRes.query ? `AND ${sessionsFilterRes.query}` : ""}
    GROUP BY t.session_id
    ${orderByToDorisSQL(orderBy ? [orderBy] : null, sessionColsForDoris)}
    ${limit !== undefined && page !== undefined ? `LIMIT {limit: Int32} OFFSET {offset: Int32}` : ""}
  `;

  const res = await queryDoris<T>({
    query,
    params: {
      projectId,
      limit: limit,
      offset: limit && page ? limit * page : 0,
      ...(traceTimestampValue ? { traceTimestamp: traceTimestampValue } : {}),
      ...sessionsFilterRes.params,
    },
    tags: {
      ...(props.tags ?? {}),
      feature: "tracing",
      type: "sessions-table",
      projectId,
    },
  });

  return res;
};
