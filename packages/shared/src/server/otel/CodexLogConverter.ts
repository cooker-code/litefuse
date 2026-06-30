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
  body?: OtelAnyValue;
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

export type OtelLogsToPromptSpansResult = {
  resourceSpans: any[];
  converted: number;
};

const CLAUDE_CODE_SERVICE_NAMES = new Set(["claude-code", "claude_code"]);
const CLAUDE_CODE_USER_PROMPT_EVENT_NAME = "claude_code.user_prompt";
const CLAUDE_CODE_LLM_REQUEST_SPAN_NAME = "claude_code.llm_request";
const CLAUDE_CODE_API_REQUEST_BODY_EVENT_NAMES = new Set([
  "api_request_body",
  "claude_code.api_request_body",
]);
const CLAUDE_CODE_API_RESPONSE_BODY_EVENT_NAMES = new Set([
  "api_response_body",
  "claude_code.api_response_body",
]);
const FALLBACK_SERVICE_NAME = "agent_logs";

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

type ConvertedLogSpan = {
  scopeName: string;
  fallbackServiceName: string;
  span: any;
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
}): ConvertedLogSpan | null {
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
    scopeName: handler.scopeName,
    fallbackServiceName: handler.fallbackServiceName,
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

function buildClaudeCodeApiBodySpan(params: {
  projectId: string;
  resourceAttributes: Record<string, unknown>;
  logRecord: OtelLogRecord;
  logAttributes: Record<string, unknown>;
  apiBodyGroupKey: string;
}): ConvertedLogSpan | null {
  if (
    !CLAUDE_CODE_SERVICE_NAMES.has(getServiceName(params.resourceAttributes))
  ) {
    return null;
  }

  const eventName = toStringValue(params.logAttributes["event.name"]);
  const isRequest = eventName
    ? CLAUDE_CODE_API_REQUEST_BODY_EVENT_NAMES.has(eventName)
    : false;
  const isResponse = eventName
    ? CLAUDE_CODE_API_RESPONSE_BODY_EVENT_NAMES.has(eventName)
    : false;

  if (!isRequest && !isResponse) {
    return null;
  }

  const body = toStringValue(
    params.logAttributes.body ??
      (params.logRecord.body
        ? convertAnyValueToPlainJavascript(params.logRecord.body)
        : undefined),
  );
  if (!body) {
    return null;
  }

  const timestamp =
    toUnixNano(params.logAttributes["event.timestamp"]) ??
    toUnixNano(params.logRecord.timeUnixNano) ??
    toUnixNano(params.logRecord.observedTimeUnixNano) ??
    String(BigInt(Date.now()) * 1_000_000n);
  const conversationId = toStringValue(
    params.logAttributes["session.id"] ??
      params.resourceAttributes["session.id"] ??
      params.logAttributes["conversation.id"],
  );
  const originalTraceId =
    parseOtelId(params.logRecord.traceId, 32) ??
    toStringValue(params.logRecord.traceId);
  const originalSpanId =
    parseOtelId(params.logRecord.spanId, 16) ??
    toStringValue(params.logRecord.spanId);
  const ids = buildSyntheticIds({
    projectId: params.projectId,
    conversationId,
    timestamp: originalTraceId ?? conversationId ?? timestamp,
    prompt: `claude_code.api_body:${params.apiBodyGroupKey}`,
  });
  const traceId = originalTraceId ?? ids.traceId;
  const spanId = ids.spanId;
  const environment =
    toStringValue(params.resourceAttributes["deployment.environment"]) ??
    toStringValue(params.resourceAttributes.env) ??
    "default";

  const attributes = [
    asOtelStringAttribute("langfuse.observation.type", "generation"),
    isRequest
      ? asOtelStringAttribute("langfuse.observation.input", body)
      : asOtelStringAttribute("langfuse.observation.output", body),
    asOtelStringAttribute("langfuse.environment", environment),
    asOtelStringAttribute("session.id", conversationId),
    asOtelStringAttribute(
      "langfuse.observation.model.name",
      params.logAttributes.model ??
        params.logAttributes["model.name"] ??
        params.logAttributes["gen_ai.request.model"],
    ),
    asOtelStringAttribute("event.name", eventName),
    asOtelStringAttribute(
      "langfuse.observation.metadata.agent_source",
      "claude_code",
    ),
    asOtelStringAttribute(
      "langfuse.observation.metadata.claude_code_log_event_name",
      eventName,
    ),
    asOtelStringAttribute(
      "langfuse.observation.metadata.claude_code_session_id",
      conversationId,
    ),
    asOtelStringAttribute(
      "langfuse.observation.metadata.claude_code_log_trace_id",
      originalTraceId,
    ),
    asOtelStringAttribute(
      "langfuse.observation.metadata.claude_code_log_span_id",
      originalSpanId,
    ),
    asOtelStringAttribute(
      "langfuse.observation.metadata.claude_code_event_timestamp",
      params.logAttributes["event.timestamp"],
    ),
  ].filter((attr): attr is OtelKeyValue => Boolean(attr));

  return {
    scopeName: "claude-code-otel-logs",
    fallbackServiceName: "claude-code",
    span: {
      traceId,
      spanId,
      ...(originalSpanId ? { parentSpanId: originalSpanId } : {}),
      name: CLAUDE_CODE_LLM_REQUEST_SPAN_NAME,
      kind: 1,
      startTimeUnixNano: timestamp,
      endTimeUnixNano: timestamp,
      attributes,
      status: { code: 1 },
    },
  };
}

function mergeConvertedSpanAttributes(
  existing: ConvertedLogSpan,
  incoming: ConvertedLogSpan,
) {
  const attributesByKey = new Map<string, OtelKeyValue>();
  for (const attr of existing.span.attributes ?? []) {
    attributesByKey.set(attr.key, attr);
  }
  for (const attr of incoming.span.attributes ?? []) {
    attributesByKey.set(attr.key, attr);
  }

  existing.span.attributes = Array.from(attributesByKey.values());
  existing.span.endTimeUnixNano = incoming.span.endTimeUnixNano;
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
    const spans: ConvertedLogSpan[] = [];
    const claudeCodeApiBodySpansByNativeId = new Map<
      string,
      ConvertedLogSpan
    >();
    const pendingClaudeCodeApiBodyGroupByNativeId = new Map<string, string>();

    for (const scopeLog of resourceLog.scopeLogs ?? []) {
      for (const logRecord of scopeLog.logRecords ?? []) {
        const logAttributes = attributesToRecord(logRecord.attributes);
        const convertedPromptSpan = buildPromptSpan({
          projectId: params.projectId,
          resourceAttributes,
          logRecord,
          logAttributes,
        });
        if (convertedPromptSpan) {
          spans.push(convertedPromptSpan);
          converted += 1;
          continue;
        }

        const eventName = toStringValue(logAttributes["event.name"]);
        const isClaudeCodeApiRequestBody = eventName
          ? CLAUDE_CODE_API_REQUEST_BODY_EVENT_NAMES.has(eventName)
          : false;
        const isClaudeCodeApiResponseBody = eventName
          ? CLAUDE_CODE_API_RESPONSE_BODY_EVENT_NAMES.has(eventName)
          : false;
        const nativeTraceId =
          parseOtelId(logRecord.traceId, 32) ??
          toStringValue(logRecord.traceId);
        const nativeSpanId =
          parseOtelId(logRecord.spanId, 16) ?? toStringValue(logRecord.spanId);
        const nativeKey = [nativeTraceId, nativeSpanId].join(":");
        const eventSequence =
          toStringValue(logAttributes["event.sequence"]) ??
          toStringValue(logAttributes["event.timestamp"]) ??
          toStringValue(logRecord.timeUnixNano) ??
          toStringValue(logRecord.observedTimeUnixNano) ??
          createHash("sha256")
            .update(JSON.stringify(logAttributes))
            .digest("hex")
            .slice(0, 16);
        let apiBodyGroupKey = `${nativeKey}:${eventSequence}`;
        if (isClaudeCodeApiRequestBody) {
          pendingClaudeCodeApiBodyGroupByNativeId.set(
            nativeKey,
            apiBodyGroupKey,
          );
        } else if (isClaudeCodeApiResponseBody) {
          apiBodyGroupKey =
            pendingClaudeCodeApiBodyGroupByNativeId.get(nativeKey) ??
            apiBodyGroupKey;
          pendingClaudeCodeApiBodyGroupByNativeId.delete(nativeKey);
        }

        const convertedApiBodySpan = buildClaudeCodeApiBodySpan({
          projectId: params.projectId,
          resourceAttributes,
          logRecord,
          logAttributes,
          apiBodyGroupKey,
        });
        if (convertedApiBodySpan) {
          const nativeKey = [
            convertedApiBodySpan.span.traceId,
            convertedApiBodySpan.span.spanId,
          ].join(":");
          const existing =
            claudeCodeApiBodySpansByNativeId.get(nativeKey) ?? null;
          if (existing) {
            mergeConvertedSpanAttributes(existing, convertedApiBodySpan);
          } else {
            claudeCodeApiBodySpansByNativeId.set(
              nativeKey,
              convertedApiBodySpan,
            );
          }
          converted += 1;
        }
      }
    }

    spans.push(...claudeCodeApiBodySpansByNativeId.values());

    if (spans.length > 0) {
      const spansByScopeName = new Map<string, any[]>();
      for (const { scopeName, span } of spans) {
        const scopedSpans = spansByScopeName.get(scopeName) ?? [];
        scopedSpans.push(span);
        spansByScopeName.set(scopeName, scopedSpans);
      }

      resourceSpans.push({
        resource: {
          attributes: buildResourceAttributes(
            resourceAttributes,
            spans[0].fallbackServiceName,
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
