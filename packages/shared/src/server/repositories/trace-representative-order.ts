import {
  codexAgentSemanticSpanNames,
  codexInternalSpanNames,
} from "../otel/codexSpanSemantics";

const quoteSqlString = (value: string) => `'${value.replaceAll("'", "''")}'`;

export const agentSemanticTraceNames = codexAgentSemanticSpanNames;

export const codexInternalTraceNames = codexInternalSpanNames;

export const agentSemanticTraceNameListSql = agentSemanticTraceNames
  .map(quoteSqlString)
  .join(", ");

export const codexInternalTraceNameListSql = codexInternalTraceNames
  .map(quoteSqlString)
  .join(", ");

export const agentSemanticTracePredicateSql = `
  name IN (${agentSemanticTraceNameListSql})
  OR input IS NOT NULL
  OR output IS NOT NULL
`;

export const traceRootPreferredOrderSql = `
  CASE WHEN parent_span_id = '' THEN 0 ELSE 1 END,
  start_time ASC,
  event_ts DESC
`;

export const traceSemanticDisplayOrderSql = `
  CASE
    WHEN name IN ('codex.user_prompt', 'claude_code.user_prompt') THEN 0
    WHEN input IS NOT NULL OR output IS NOT NULL THEN 1
    WHEN name IN (${agentSemanticTraceNameListSql}) THEN 2
    WHEN parent_span_id = '' THEN 3
    ELSE 4
  END,
  start_time ASC,
  event_ts DESC
`;

export const traceInputPreferredOrderSql = `
  CASE WHEN input IS NOT NULL THEN 0 ELSE 1 END,
  ${traceSemanticDisplayOrderSql}
`;

export const traceOutputPreferredOrderSql = `
  CASE WHEN output IS NOT NULL THEN 0 ELSE 1 END,
  ${traceSemanticDisplayOrderSql}
`;
