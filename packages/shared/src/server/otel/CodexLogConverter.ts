import { createHash } from "crypto";

type OtelAnyValue = Record<string, any>;

type OtelKeyValue = {
  key: string;
  value: OtelAnyValue;
};

type OtelLogRecord = {
  observedTimeUnixNano?: string | number | Record<string, number>;
  timeUnixNano?: string | number | Record<string, number>;
  traceId?: unknown;
  spanId?: unknown;
  attributes?: OtelKeyValue[];
};

type OtelScopeLogs = {
  logRecords?: OtelLogRecord[];
};

type OtelResourceLogs = {
  resource?: {
    attributes?: OtelKeyValue[];
  };
  scopeLogs?: OtelScopeLogs[];
};

export type OtelLogsToCodexPromptSpansResult = {
  resourceSpans: any[];
  converted: number;
};

const CODEX_USER_PROMPT_EVENT_NAME = "codex.user_prompt";
const FALLBACK_SERVICE_NAME = "codex_logs";

function convertAnyValueToPlainJavascript(value: OtelAnyValue): unknown {
  if (!value) return undefined;
  if (value.stringValue !== undefined) return value.stringValue;
  if (value.doubleValue !== undefined) return value.doubleValue;
  if (value.boolValue !== undefined) return value.boolValue;
  if (value.bytesValue !== undefined) return value.bytesValue;
  if (value.arrayValue?.values !== undefined) {
    return value.arrayValue.values.map((v: OtelAnyValue) =>
      convertAnyValueToPlainJavascript(v),
    );
  }
  if (value.kvlistValue?.values !== undefined) {
    return Object.fromEntries(
      value.kvlistValue.values.map((v: OtelKeyValue) => [
        v.key,
        convertAnyValueToPlainJavascript(v.value),
      ]),
    );
  }
  if (typeof value.intValue === "number") return value.intValue;
  if (typeof value.intValue === "string") return value.intValue;
  if (value.intValue?.high === 0) return value.intValue.low;
  if (value.intValue?.high !== undefined && value.intValue?.low !== undefined) {
    return value.intValue.high * Math.pow(2, 32) + value.intValue.low;
  }
  return JSON.stringify(value);
}

function attributesToRecord(
  attributes?: OtelKeyValue[],
): Record<string, unknown> {
  return Object.fromEntries(
    (attributes ?? []).map((attr) => [
      attr.key,
      convertAnyValueToPlainJavascript(attr.value),
    ]),
  );
}

function toStringValue(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function asOtelStringAttribute(
  key: string,
  value: unknown,
): OtelKeyValue | null {
  const stringValue = toStringValue(value);
  if (!stringValue) return null;
  return {
    key,
    value: { stringValue },
  };
}

function toUnixNano(value: unknown): string | undefined {
  if (typeof value === "string" && /^\d+$/.test(value) && value !== "0") {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return String(Math.trunc(value));
  }
  if (value && typeof value === "object" && "high" in value && "low" in value) {
    const { high, low } = value as { high: number; low: number };
    return String(high * Math.pow(2, 32) + low);
  }
  const parsedDate = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (Number.isFinite(parsedDate)) {
    return String(BigInt(parsedDate) * 1_000_000n);
  }
  return undefined;
}

function stableHex(input: string, length: number): string {
  return createHash("sha256").update(input).digest("hex").slice(0, length);
}

function buildSyntheticIds(params: {
  projectId: string;
  conversationId?: string;
  timestamp: string;
  prompt: string;
}): { traceId: string; spanId: string } {
  const base = [
    params.projectId,
    params.conversationId ?? "",
    params.timestamp,
    params.prompt,
  ].join(":");

  return {
    traceId: stableHex(`trace:${base}`, 32),
    spanId: stableHex(`span:${base}`, 16),
  };
}

function buildResourceAttributes(
  resourceAttributes: Record<string, unknown>,
): OtelKeyValue[] {
  return [
    asOtelStringAttribute(
      "service.name",
      resourceAttributes["service.name"] ?? FALLBACK_SERVICE_NAME,
    ),
    asOtelStringAttribute(
      "service.version",
      resourceAttributes["service.version"],
    ),
    asOtelStringAttribute(
      "telemetry.sdk.language",
      resourceAttributes["telemetry.sdk.language"],
    ),
    asOtelStringAttribute(
      "telemetry.sdk.name",
      resourceAttributes["telemetry.sdk.name"],
    ),
    asOtelStringAttribute(
      "telemetry.sdk.version",
      resourceAttributes["telemetry.sdk.version"],
    ),
    asOtelStringAttribute(
      "deployment.environment",
      resourceAttributes["deployment.environment"] ?? resourceAttributes.env,
    ),
  ].filter((attr): attr is OtelKeyValue => Boolean(attr));
}

function buildPromptSpan(params: {
  projectId: string;
  resourceAttributes: Record<string, unknown>;
  logRecord: OtelLogRecord;
  logAttributes: Record<string, unknown>;
}): any | null {
  const eventName = params.logAttributes["event.name"];
  const prompt = toStringValue(params.logAttributes.prompt);

  if (eventName !== CODEX_USER_PROMPT_EVENT_NAME || !prompt) {
    return null;
  }

  const timestamp =
    toUnixNano(params.logAttributes["event.timestamp"]) ??
    toUnixNano(params.logRecord.timeUnixNano) ??
    toUnixNano(params.logRecord.observedTimeUnixNano) ??
    String(BigInt(Date.now()) * 1_000_000n);
  const conversationId = toStringValue(params.logAttributes["conversation.id"]);
  const ids = buildSyntheticIds({
    projectId: params.projectId,
    conversationId,
    timestamp,
    prompt,
  });
  const originalTraceId = toStringValue(params.logRecord.traceId);
  const originalSpanId = toStringValue(params.logRecord.spanId);
  const environment =
    toStringValue(params.resourceAttributes["deployment.environment"]) ??
    toStringValue(params.resourceAttributes.env) ??
    "default";

  const attributes = [
    asOtelStringAttribute("langfuse.observation.type", "generation"),
    asOtelStringAttribute("langfuse.trace.name", CODEX_USER_PROMPT_EVENT_NAME),
    asOtelStringAttribute("langfuse.observation.input", prompt),
    asOtelStringAttribute("langfuse.environment", environment),
    asOtelStringAttribute("session.id", conversationId),
    asOtelStringAttribute(
      "langfuse.observation.model.name",
      params.logAttributes.model ?? params.logAttributes.slug,
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_conversation_id",
      conversationId,
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_prompt_length",
      params.logAttributes.prompt_length,
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_log_trace_id",
      originalTraceId,
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_log_span_id",
      originalSpanId,
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_event_timestamp",
      params.logAttributes["event.timestamp"],
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.codex_originator",
      params.logAttributes.originator,
    ),
  ].filter((attr): attr is OtelKeyValue => Boolean(attr));

  return {
    traceId: ids.traceId,
    spanId: ids.spanId,
    name: CODEX_USER_PROMPT_EVENT_NAME,
    kind: 1,
    startTimeUnixNano: timestamp,
    endTimeUnixNano: timestamp,
    attributes,
    status: { code: 1 },
  };
}

export function convertOtelLogsToCodexPromptSpans(params: {
  projectId: string;
  resourceLogs: OtelResourceLogs[];
}): OtelLogsToCodexPromptSpansResult {
  const resourceSpans: any[] = [];
  let converted = 0;

  for (const resourceLog of params.resourceLogs ?? []) {
    const resourceAttributes = attributesToRecord(
      resourceLog.resource?.attributes,
    );
    const spans: any[] = [];

    for (const scopeLog of resourceLog.scopeLogs ?? []) {
      for (const logRecord of scopeLog.logRecords ?? []) {
        const span = buildPromptSpan({
          projectId: params.projectId,
          resourceAttributes,
          logRecord,
          logAttributes: attributesToRecord(logRecord.attributes),
        });
        if (span) {
          spans.push(span);
          converted += 1;
        }
      }
    }

    if (spans.length > 0) {
      resourceSpans.push({
        resource: {
          attributes: buildResourceAttributes(resourceAttributes),
        },
        scopeSpans: [
          {
            scope: {
              name: "codex-otel-logs",
              version: "1",
              attributes: [],
            },
            spans,
          },
        ],
      });
    }
  }

  return { resourceSpans, converted };
}
