import {
  convertOtelLogsToPromptSpans,
  OtelIngestionProcessor,
} from "@langfuse/shared/src/server";

describe("agent OTEL log conversion", () => {
  it("ignores Codex log events because Codex Desktop ingestion is disabled", () => {
    const { resourceSpans, converted } = convertOtelLogsToPromptSpans({
      projectId: "test-project",
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: "service.name", value: { stringValue: "codex_exec" } },
              { key: "env", value: { stringValue: "litefuse-local" } },
            ],
          },
          scopeLogs: [
            {
              logRecords: [
                {
                  observedTimeUnixNano: "1782215694530864000",
                  traceId: "c996a852bff60a8dd5efbe77675e8279",
                  spanId: "10083592a06dd087",
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "codex.user_prompt" },
                    },
                    {
                      key: "prompt",
                      value: {
                        stringValue: "Reply with exactly: codex-input-test",
                      },
                    },
                  ],
                },
                {
                  observedTimeUnixNano: "1782215695530864000",
                  traceId: "c996a852bff60a8dd5efbe77675e8279",
                  spanId: "10083592a06dd088",
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "codex.tool_result" },
                    },
                    {
                      key: "output",
                      value: { stringValue: "Process exited with code 0" },
                    },
                  ],
                },
                {
                  observedTimeUnixNano: "1782215696530864000",
                  traceId: "c996a852bff60a8dd5efbe77675e8279",
                  spanId: "10083592a06dd089",
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "codex.assistant_output" },
                    },
                    {
                      key: "output",
                      value: { stringValue: "codex output" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(converted).toBe(0);
    expect(resourceSpans).toEqual([]);
  });

  it("converts Claude Code user_prompt logs to spans with input", async () => {
    const { resourceSpans, converted } = convertOtelLogsToPromptSpans({
      projectId: "test-project",
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: "service.name", value: { stringValue: "claude-code" } },
              { key: "service.version", value: { stringValue: "2.1.185" } },
              {
                key: "deployment.environment",
                value: { stringValue: "litefuse-local" },
              },
            ],
          },
          scopeLogs: [
            {
              logRecords: [
                {
                  observedTimeUnixNano: "1782215694530864000",
                  traceId: "9a1f75935a231b96504a722638991fc0",
                  spanId: "e92a36ee56e138d1",
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "user_prompt" },
                    },
                    {
                      key: "prompt",
                      value: {
                        stringValue: "Reply with exactly: claude-input-test",
                      },
                    },
                    {
                      key: "prompt_length",
                      value: { intValue: 37 },
                    },
                    {
                      key: "session.id",
                      value: {
                        stringValue: "32e4b649-16fb-4f5f-bc3e-22b4a11681e9",
                      },
                    },
                    {
                      key: "user.email",
                      value: { stringValue: "private@example.com" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(converted).toBe(1);
    expect(resourceSpans).toHaveLength(1);

    const convertedSpan = resourceSpans[0].scopeSpans[0].spans[0];
    expect(convertedSpan.name).toBe("claude_code.user_prompt");
    expect(convertedSpan.traceId).toBe("9a1f75935a231b96504a722638991fc0");
    expect(convertedSpan.parentSpanId).toBe("e92a36ee56e138d1");

    const processor = new OtelIngestionProcessor({
      projectId: "test-project",
    });
    (processor as any).seenTraces = new Set();
    (processor as any).isInitialized = true;

    const events = await processor.processToIngestionEvents(resourceSpans);
    const traceEvent = events.find((event) => event.type === "trace-create");
    const generationEvent = events.find(
      (event) => event.type === "generation-create",
    );

    expect(traceEvent?.body.input).toBe(
      "Reply with exactly: claude-input-test",
    );
    expect(generationEvent?.body.input).toBe(
      "Reply with exactly: claude-input-test",
    );
    expect(generationEvent?.body.traceId).toBe(
      "9a1f75935a231b96504a722638991fc0",
    );
    expect(generationEvent?.body.parentObservationId).toBe("e92a36ee56e138d1");
    expect(JSON.stringify(traceEvent?.body.metadata)).not.toContain(
      "private@example.com",
    );
  });

  it("converts Claude Code raw API body logs to the native llm_request observation", async () => {
    const traceId = "20170f6b63b72582063a6438e1ed42e9";
    const llmRequestSpanId = "a3cd2af219f8a131";
    const requestBody = '{"messages":[{"role":"user","content":"hi"}]}';
    const responseBody =
      '{"content":[{"type":"text","text":"hello from Claude"}]}';

    const { resourceSpans, converted } = convertOtelLogsToPromptSpans({
      projectId: "test-project",
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: "service.name", value: { stringValue: "claude-code" } },
              { key: "service.version", value: { stringValue: "2.1.193" } },
              {
                key: "deployment.environment",
                value: { stringValue: "litefuse-local" },
              },
            ],
          },
          scopeLogs: [
            {
              logRecords: [
                {
                  observedTimeUnixNano: "1782215694530864000",
                  traceId,
                  spanId: llmRequestSpanId,
                  body: { stringValue: "claude_code.api_request_body" },
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "api_request_body" },
                    },
                    {
                      key: "body",
                      value: { stringValue: requestBody },
                    },
                    {
                      key: "session.id",
                      value: {
                        stringValue: "bc23eef6-f42c-4a54-b083-afc619fb858c",
                      },
                    },
                    {
                      key: "model",
                      value: { stringValue: "claude-sonnet-4-6" },
                    },
                  ],
                },
                {
                  observedTimeUnixNano: "1782215695530864000",
                  traceId,
                  spanId: llmRequestSpanId,
                  body: { stringValue: "claude_code.api_response_body" },
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "api_response_body" },
                    },
                    {
                      key: "body",
                      value: { stringValue: responseBody },
                    },
                    {
                      key: "session.id",
                      value: {
                        stringValue: "bc23eef6-f42c-4a54-b083-afc619fb858c",
                      },
                    },
                    {
                      key: "model",
                      value: { stringValue: "claude-sonnet-4-6" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(converted).toBe(2);
    expect(resourceSpans).toHaveLength(1);

    const convertedSpans = resourceSpans[0].scopeSpans[0].spans;
    expect(convertedSpans).toHaveLength(1);
    expect(convertedSpans[0].name).toBe("claude_code.llm_request");
    expect(convertedSpans[0].traceId).toBe(traceId);
    expect(convertedSpans[0].spanId).not.toBe(llmRequestSpanId);
    expect(convertedSpans[0].parentSpanId).toBe(llmRequestSpanId);

    const processor = new OtelIngestionProcessor({
      projectId: "test-project",
    });
    (processor as any).seenTraces = new Set();
    (processor as any).isInitialized = true;

    const events = await processor.processToIngestionEvents(resourceSpans);
    const generationEvents = events.filter(
      (event) => event.type === "generation-create",
    );

    expect(generationEvents).toHaveLength(1);
    expect(generationEvents[0].body.id).not.toBe(llmRequestSpanId);
    expect(generationEvents[0].body.parentObservationId).toBe(llmRequestSpanId);
    expect(generationEvents[0].body.input).toBe(requestBody);
    expect(generationEvents[0].body.output).toBe(responseBody);
  });
});
