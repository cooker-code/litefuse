import {
  convertOtelLogsToCodexPromptSpans,
  OtelIngestionProcessor,
} from "@langfuse/shared/src/server";

describe("Codex OTEL log conversion", () => {
  it("converts codex.user_prompt logs to spans with input", async () => {
    const { resourceSpans, converted } = convertOtelLogsToCodexPromptSpans({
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
});
