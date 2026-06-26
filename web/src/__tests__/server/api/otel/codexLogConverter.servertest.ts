import {
  convertOtelLogsToPromptSpans,
  OtelIngestionProcessor,
} from "@langfuse/shared/src/server";

describe("agent OTEL log conversion", () => {
  it("converts codex.user_prompt logs to spans with input", async () => {
    const { resourceSpans, converted } = convertOtelLogsToPromptSpans({
      projectId: "test-project",
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: "service.name", value: { stringValue: "codex_exec" } },
              { key: "service.version", value: { stringValue: "0.135.0" } },
              { key: "env", value: { stringValue: "litefuse-local" } },
            ],
          },
          scopeLogs: [
            {
              logRecords: [
                {
                  timeUnixNano: "0",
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
                    {
                      key: "prompt_length",
                      value: { stringValue: "42" },
                    },
                    {
                      key: "event.timestamp",
                      value: { stringValue: "2026-06-23T11:54:54.530Z" },
                    },
                    {
                      key: "conversation.id",
                      value: {
                        stringValue: "019ef455-5576-7792-bc39-446973f77469",
                      },
                    },
                    { key: "model", value: { stringValue: "gpt-5.5" } },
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

    expect(traceEvent?.body.input).toBe("Reply with exactly: codex-input-test");
    expect(generationEvent?.body.input).toBe(
      "Reply with exactly: codex-input-test",
    );
    expect(JSON.stringify(traceEvent?.body.metadata)).not.toContain(
      "private@example.com",
    );
  });

  it("keeps prompt logs on the native Codex trace when span context exists", async () => {
    const { resourceSpans } = convertOtelLogsToPromptSpans({
      projectId: "test-project",
      resourceLogs: [
        {
          scopeLogs: [
            {
              logRecords: [
                {
                  observedTimeUnixNano: "1782215694530864000",
                  traceId: "47af75935a231b96504a722638991fc0",
                  spanId: "d82a36ee56e138d1",
                  attributes: [
                    {
                      key: "event.name",
                      value: { stringValue: "codex.user_prompt" },
                    },
                    {
                      key: "prompt",
                      value: { stringValue: "connect this prompt to the run" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const convertedSpan = resourceSpans[0].scopeSpans[0].spans[0];
    expect(convertedSpan.traceId).toBe("47af75935a231b96504a722638991fc0");
    expect(convertedSpan.spanId).not.toBe("d82a36ee56e138d1");
    expect(convertedSpan.parentSpanId).toBe("d82a36ee56e138d1");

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

    expect(traceEvent?.body.id).toBe("47af75935a231b96504a722638991fc0");
    expect(traceEvent?.body.input).toBe("connect this prompt to the run");
    expect(generationEvent?.body.traceId).toBe(
      "47af75935a231b96504a722638991fc0",
    );
    expect(generationEvent?.body.parentObservationId).toBe("d82a36ee56e138d1");
    expect(generationEvent?.body.input).toBe("connect this prompt to the run");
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
});
