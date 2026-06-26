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

export type OtelLogsToPromptSpansResult = OtelLogsToCodexPromptSpansResult;

const CODEX_USER_PROMPT_EVENT_NAME = "codex.user_prompt";
const CLAUDE_CODE_SERVICE_NAMES = new Set(["claude-code", "claude_code"]);
const CLAUDE_CODE_USER_PROMPT_EVENT_NAME = "claude_code.user_prompt";
const FALLBACK_SERVICE_NAME = "codex_logs";

type PromptLogHandlerContext = {
  resourceAttributes: Record<string, unknown>;
  logAttributes: Record<string, unknown>;
};

type PromptLogHandler = {
  source: string;
  spanName: string;
  scopeName: string;
  fallbackServiceName: string;
  matches: (context: PromptLogHandlerContext) => boolean;
  conversationId: (context: PromptLogHandlerContext) => string | undefined;
  modelName: (context: PromptLogHandlerContext) => unknown;
  metadataAttributes: (
    context: PromptLogHandlerContext & {
      conversationId?: string;
      originalTraceId?: string;
      originalSpanId?: string;
    },
  ) => Array<[string, unknown]>;
};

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

function parseOtelId(value: unknown, expectedHexLength: number): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value === "string") {
    const trimmed = value.trim();
    const normalized = trimmed.toLowerCase();
    if (
      normalized.length === expectedHexLength &&
      /^[0-9a-f]+$/.test(normalized)
    ) {
      return normalized;
    }

    if (/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length % 4 === 0) {
      const decoded = Buffer.from(trimmed, "base64");
      if (decoded.length === expectedHexLength / 2) {
        return decoded.toString("hex");
      }
    }

    return null;
  }

  if (Array.isArray(value) || value instanceof Uint8Array) {
    const decoded = Buffer.from(value);
    return decoded.length === expectedHexLength / 2
      ? decoded.toString("hex")
      : null;
  }

  if (typeof value === "object" && "data" in value) {
    return parseOtelId((value as { data?: unknown }).data, expectedHexLength);
  }

  return null;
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
  fallbackServiceName = FALLBACK_SERVICE_NAME,
): OtelKeyValue[] {
  return [
    asOtelStringAttribute(
      "service.name",
      resourceAttributes["service.name"] ?? fallbackServiceName,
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

function getServiceName(resourceAttributes: Record<string, unknown>): string {
  return toStringValue(resourceAttributes["service.name"])?.toLowerCase() ?? "";
}

const promptLogHandlers: PromptLogHandler[] = [
  {
    source: "codex",
    spanName: CODEX_USER_PROMPT_EVENT_NAME,
    scopeName: "codex-otel-logs",
    fallbackServiceName: "codex_logs",
    matches: ({ logAttributes }) =>
      logAttributes["event.name"] === CODEX_USER_PROMPT_EVENT_NAME,
    conversationId: ({ logAttributes }) =>
      toStringValue(logAttributes["conversation.id"]),
    modelName: ({ logAttributes }) => logAttributes.model ?? logAttributes.slug,
    metadataAttributes: ({
      logAttributes,
      conversationId,
      originalTraceId,
      originalSpanId,
    }) => [
      ["langfuse.trace.metadata.codex_conversation_id", conversationId],
      [
        "langfuse.trace.metadata.codex_prompt_length",
        logAttributes.prompt_length,
      ],
      ["langfuse.trace.metadata.codex_log_trace_id", originalTraceId],
      ["langfuse.trace.metadata.codex_log_span_id", originalSpanId],
      [
        "langfuse.trace.metadata.codex_event_timestamp",
        logAttributes["event.timestamp"],
      ],
      ["langfuse.trace.metadata.codex_originator", logAttributes.originator],
    ],
  },
  {
    source: "claude_code",
    spanName: CLAUDE_CODE_USER_PROMPT_EVENT_NAME,
    scopeName: "claude-code-otel-logs",
    fallbackServiceName: "claude-code",
    matches: ({ resourceAttributes, logAttributes }) => {
      const eventName = logAttributes["event.name"];
      if (eventName === CLAUDE_CODE_USER_PROMPT_EVENT_NAME) return true;

      return (
        eventName === "user_prompt" &&
        CLAUDE_CODE_SERVICE_NAMES.has(getServiceName(resourceAttributes))
      );
    },
    conversationId: ({ resourceAttributes, logAttributes }) =>
      toStringValue(
        logAttributes["session.id"] ??
          resourceAttributes["session.id"] ??
          logAttributes["conversation.id"],
      ),
    modelName: ({ logAttributes }) =>
      logAttributes.model ??
      logAttributes["model.name"] ??
      logAttributes["gen_ai.request.model"],
    metadataAttributes: ({
      logAttributes,
      conversationId,
      originalTraceId,
      originalSpanId,
    }) => [
      ["langfuse.trace.metadata.claude_code_session_id", conversationId],
      [
        "langfuse.trace.metadata.claude_code_prompt_length",
        logAttributes.prompt_length,
      ],
      ["langfuse.trace.metadata.claude_code_log_trace_id", originalTraceId],
      ["langfuse.trace.metadata.claude_code_log_span_id", originalSpanId],
      [
        "langfuse.trace.metadata.claude_code_event_timestamp",
        logAttributes["event.timestamp"],
      ],
    ],
  },
];

function buildPromptSpan(params: {
  projectId: string;
  resourceAttributes: Record<string, unknown>;
  logRecord: OtelLogRecord;
  logAttributes: Record<string, unknown>;
}): { span: any; handler: PromptLogHandler } | null {
  const prompt = toStringValue(params.logAttributes.prompt);
  const context: PromptLogHandlerContext = {
    resourceAttributes: params.resourceAttributes,
    logAttributes: params.logAttributes,
  };
  const handler = promptLogHandlers.find((candidate) =>
    candidate.matches(context),
  );

  if (!handler || !prompt) {
    return null;
  }

  const timestamp =
    toUnixNano(params.logAttributes["event.timestamp"]) ??
    toUnixNano(params.logRecord.timeUnixNano) ??
    toUnixNano(params.logRecord.observedTimeUnixNano) ??
    String(BigInt(Date.now()) * 1_000_000n);
  const conversationId = handler.conversationId(context);
  const ids = buildSyntheticIds({
    projectId: params.projectId,
    conversationId,
    timestamp,
    prompt,
  });
  const originalTraceId =
    parseOtelId(params.logRecord.traceId, 32) ??
    toStringValue(params.logRecord.traceId);
  const originalSpanId =
    parseOtelId(params.logRecord.spanId, 16) ??
    toStringValue(params.logRecord.spanId);
  const shouldAttachToNativeTrace = Boolean(originalTraceId && originalSpanId);
  const environment =
    toStringValue(params.resourceAttributes["deployment.environment"]) ??
    toStringValue(params.resourceAttributes.env) ??
    "default";

  const attributes = [
    asOtelStringAttribute("langfuse.observation.type", "generation"),
    asOtelStringAttribute("langfuse.trace.name", handler.spanName),
    asOtelStringAttribute("langfuse.trace.input", prompt),
    asOtelStringAttribute("langfuse.observation.input", prompt),
    asOtelStringAttribute("langfuse.environment", environment),
    asOtelStringAttribute("session.id", conversationId),
    asOtelStringAttribute(
      "langfuse.observation.model.name",
      handler.modelName(context),
    ),
    asOtelStringAttribute(
      "langfuse.trace.metadata.agent_source",
      handler.source,
    ),
    ...handler
      .metadataAttributes({
        ...context,
        conversationId,
        originalTraceId,
        originalSpanId,
      })
      .map(([key, value]) => asOtelStringAttribute(key, value)),
  ].filter((attr): attr is OtelKeyValue => Boolean(attr));

  return {
    handler,
    span: {
      traceId: shouldAttachToNativeTrace ? originalTraceId : ids.traceId,
      spanId: ids.spanId,
      ...(shouldAttachToNativeTrace ? { parentSpanId: originalSpanId } : {}),
      name: handler.spanName,
      kind: 1,
      startTimeUnixNano: timestamp,
      endTimeUnixNano: timestamp,
      attributes,
      status: { code: 1 },
    },
  };
}

export function convertOtelLogsToPromptSpans(params: {
  projectId: string;
  resourceLogs: OtelResourceLogs[];
}): OtelLogsToPromptSpansResult {
  const resourceSpans: any[] = [];
  let converted = 0;

  for (const resourceLog of params.resourceLogs ?? []) {
    const resourceAttributes = attributesToRecord(
      resourceLog.resource?.attributes,
    );
    const spans: any[] = [];

    for (const scopeLog of resourceLog.scopeLogs ?? []) {
      for (const logRecord of scopeLog.logRecords ?? []) {
        const convertedSpan = buildPromptSpan({
          projectId: params.projectId,
          resourceAttributes,
          logRecord,
          logAttributes: attributesToRecord(logRecord.attributes),
        });
        if (convertedSpan) {
          spans.push(convertedSpan);
          converted += 1;
        }
      }
    }

    if (spans.length > 0) {
      const spansByScopeName = new Map<string, any[]>();
      for (const { handler, span } of spans) {
        const scopedSpans = spansByScopeName.get(handler.scopeName) ?? [];
        scopedSpans.push(span);
        spansByScopeName.set(handler.scopeName, scopedSpans);
      }

      resourceSpans.push({
        resource: {
          attributes: buildResourceAttributes(
            resourceAttributes,
            spans[0].handler.fallbackServiceName,
          ),
        },
        scopeSpans: Array.from(spansByScopeName.entries()).map(
          ([scopeName, scopedSpans]) => ({
            scope: {
              name: scopeName,
              version: "1",
              attributes: [],
            },
            spans: scopedSpans,
          }),
        ),
      });
    }
  }

  return { resourceSpans, converted };
}

export function convertOtelLogsToCodexPromptSpans(params: {
  projectId: string;
  resourceLogs: OtelResourceLogs[];
}): OtelLogsToCodexPromptSpansResult {
  return convertOtelLogsToPromptSpans(params);
}
