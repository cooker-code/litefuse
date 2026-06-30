import {
  checkTraceExistsAndGetTimestamp,
  createEvent,
  createTracesCh,
  dorisClient,
  formatDataForDoris,
  type EventRecordInsertType,
} from "@langfuse/shared/src/server";
import {
  getTraceById,
  getTracesIdentifierForSession,
  getTracesBySessionId,
} from "@langfuse/shared/src/server";
import { v4 } from "uuid";
import { createObservation, createTrace } from "@langfuse/shared/src/server";
import { createObservationsCh } from "@langfuse/shared/src/server";

const projectId = "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a";

async function createEventsFull(events: EventRecordInsertType[]) {
  await dorisClient().streamLoad(
    "events_full",
    formatDataForDoris(events, "events_full"),
    {
      format: "json",
      strip_outer_array: true,
      read_json_by_line: false,
      max_filter_ratio: 0.1,
      timeout: 600,
    },
  );
}

describe("Clickhouse Traces Repository Test", () => {
  it("should throw if no traces are found", async () => {
    expect(
      await getTraceById({ traceId: v4(), projectId: v4() }),
    ).toBeUndefined();
  });

  it("should return a trace if it exists", async () => {
    const traceId = v4();

    const trace = createTrace({
      id: traceId,
      project_id: projectId,
      session_id: v4(),
      timestamp: Date.now(),
      metadata: {},
      public: false,
      bookmarked: false,
      name: "Test Trace",
      tags: [],
      release: null,
      version: null,
      user_id: null,
      input: JSON.stringify({
        this: {
          is: {
            a: ["complex", "object"],
          },
        },
      }),
      output: "regular string",
      created_at: Date.now(),
      updated_at: Date.now(),
      event_ts: Date.now(),
      is_deleted: 0,
    });

    await createTracesCh([trace]);

    const result = await getTraceById({
      traceId,
      projectId,
      timestamp: new Date(trace.timestamp),
    });
    expect(result).not.toBeNull();
    if (!result) {
      return;
    }
    expect(result.id).toEqual(trace.id);
    expect(result.projectId).toEqual(trace.project_id);
    expect(result.name).toEqual(trace.name);
    expect(result.timestamp).toEqual(new Date(trace.timestamp));
    expect(result.tags).toEqual(trace.tags);
    expect(result.bookmarked).toEqual(trace.bookmarked);
    expect(result.release).toEqual(trace.release);
    expect(result.version).toEqual(trace.version);
    expect(result.userId).toEqual(trace.user_id);
    expect(result.sessionId).toEqual(trace.session_id);
    expect(result.public).toEqual(trace.public);
    expect(result.input).toEqual(JSON.parse(trace.input ?? "{}"));
    expect(result.output).toEqual("regular string");
    expect(result.metadata).toEqual(trace.metadata);
    expect(result.createdAt.getTime()).toBeCloseTo(
      new Date(trace.created_at).getTime(),
      -2, // Up to 50ms precision
    );
    expect(result.updatedAt.getTime()).toBeCloseTo(
      new Date(trace.updated_at).getTime(),
      -2, // Up to 50ms precision
    );
  });

  it("should find a trace if no timestamp is provided", async () => {
    const traceId = v4();

    const trace = createTrace({
      id: traceId,
      project_id: projectId,
      session_id: v4(),
      timestamp: Date.now(),
      metadata: {},
      public: false,
      bookmarked: false,
      name: "Test Trace",
      tags: [],
      release: null,
      version: null,
      user_id: null,
      created_at: Date.now(),
      updated_at: Date.now(),
      event_ts: Date.now(),
      is_deleted: 0,
    });

    await createTracesCh([trace]);

    const result = await getTraceById({ traceId, projectId });
    expect(result).not.toBeNull();
    if (!result) {
      return;
    }
    expect(result.id).toEqual(trace.id);
    expect(result.projectId).toEqual(trace.project_id);
    expect(result.name).toEqual(trace.name);
    expect(result.timestamp).toEqual(new Date(trace.timestamp));
    expect(result.tags).toEqual(trace.tags);
    expect(result.bookmarked).toEqual(trace.bookmarked);
    expect(result.release).toEqual(trace.release);
    expect(result.version).toEqual(trace.version);
    expect(result.userId).toEqual(trace.user_id);
    expect(result.sessionId).toEqual(trace.session_id);
    expect(result.public).toEqual(trace.public);
    expect(result.input).toEqual(null);
    expect(result.output).toEqual(null);
    expect(result.metadata).toEqual(trace.metadata);
    expect(result.createdAt.getTime()).toBeCloseTo(
      new Date(trace.created_at).getTime(),
      -2, // Up to 50ms precision
    );
    expect(result.updatedAt.getTime()).toBeCloseTo(
      new Date(trace.updated_at).getTime(),
      -2, // Up to 50ms precision
    );
  });

  it("should retrieve traces by session ID", async () => {
    const sessionId = v4();
    const trace1 = createTrace({
      id: v4(),
      project_id: projectId,
      session_id: sessionId,
      timestamp: Date.now(),
      metadata: {},
      public: false,
      bookmarked: false,
      name: "Trace 1",
      tags: [],
      release: null,
      version: null,
      user_id: null,
      created_at: Date.now(),
      updated_at: Date.now(),
      event_ts: Date.now(),
      is_deleted: 0,
    });

    const trace2 = createTrace({
      id: v4(),
      project_id: projectId,
      session_id: sessionId,
      timestamp: Date.now(),
      metadata: {},
      public: false,
      bookmarked: false,
      name: "Trace 2",
      tags: [],
      release: null,
      version: null,
      user_id: null,
      created_at: Date.now(),
      updated_at: Date.now(),
      event_ts: Date.now(),
      is_deleted: 0,
    });

    await createTracesCh([trace1, trace2]);

    const results = await getTracesBySessionId(projectId, [sessionId]);
    expect(results).toHaveLength(2);

    const resultIds = results.map((result) => result.id);
    expect(resultIds).toContain(trace1.id);
    expect(resultIds).toContain(trace2.id);
  });

  it("should retrieve full root trace data when only a child event has session ID", async () => {
    const sessionId = v4();
    const traceId = v4();
    const rootSpanId = v4();
    const childSpanId = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: rootSpanId,
        span_id: rootSpanId,
        trace_id: traceId,
        project_id: projectId,
        parent_span_id: "",
        name: "turn/start",
        trace_name: "codex turn",
        type: "SPAN",
        session_id: null,
        tags: ["root-tag"],
        bookmarked: true,
        input: "root input",
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
      createEvent({
        id: childSpanId,
        span_id: childSpanId,
        trace_id: traceId,
        project_id: projectId,
        parent_span_id: rootSpanId,
        name: "codex.user_prompt",
        trace_name: "codex turn",
        type: "GENERATION",
        session_id: sessionId,
        input: null,
        output: null,
        start_time: now + 500,
        end_time: now + 1000,
        created_at: now + 500,
        updated_at: now + 500,
        event_ts: now + 500,
      }),
    ]);

    const results = await getTracesBySessionId(projectId, [sessionId]);

    expect(results).toHaveLength(1);
    expect(results[0].id).toEqual(traceId);
    expect(results[0].sessionId).toEqual(sessionId);
    expect(results[0].tags).toEqual(["root-tag"]);
    expect(results[0].bookmarked).toBe(true);
    expect(results[0].input).toEqual("root input");
  });

  it("should use semantic child IO when a Codex internal root span has no useful IO", async () => {
    const sessionId = v4();
    const traceId = v4();
    const rootSpanId = v4();
    const promptSpanId = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: rootSpanId,
        span_id: rootSpanId,
        trace_id: traceId,
        project_id: projectId,
        parent_span_id: "",
        name: "persist_rollout_items",
        trace_name: "",
        type: "SPAN",
        session_id: null,
        tags: ["codex"],
        bookmarked: true,
        input: null,
        output: null,
        metadata: { root: "kept" },
        start_time: now,
        end_time: now + 100,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
      createEvent({
        id: promptSpanId,
        span_id: promptSpanId,
        trace_id: traceId,
        project_id: projectId,
        parent_span_id: rootSpanId,
        name: "codex.user_prompt",
        trace_name: "",
        type: "GENERATION",
        session_id: sessionId,
        input: "collect the agent work into a useful trace",
        output: null,
        start_time: now + 10,
        end_time: now + 100,
        created_at: now + 10,
        updated_at: now + 10,
        event_ts: now + 10,
      }),
    ]);

    const identifiers = await getTracesIdentifierForSession(
      projectId,
      sessionId,
    );
    const result = await getTraceById({ traceId, projectId });

    expect(identifiers).toHaveLength(1);
    expect(identifiers[0].name).toEqual("codex.user_prompt");
    expect(result).not.toBeNull();
    expect(result?.name).toEqual("codex.user_prompt");
    expect(result?.sessionId).toEqual(sessionId);
    expect(result?.tags).toEqual(["codex"]);
    expect(result?.bookmarked).toBe(true);
    expect(result?.input).toEqual("collect the agent work into a useful trace");
    expect(result?.output).toBeNull();
    expect(result?.metadata).toEqual({
      root: "kept",
      server: "Node",
      source: "API",
    });
  });

  it("should retrieve child-only traces whose root event is missing", async () => {
    const sessionId = v4();
    const traceId = v4();
    const missingRootSpanId = v4();
    const childSpanId = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: childSpanId,
        span_id: childSpanId,
        trace_id: traceId,
        project_id: projectId,
        parent_span_id: missingRootSpanId,
        name: "codex.user_prompt",
        trace_name: "codex.user_prompt",
        type: "GENERATION",
        session_id: sessionId,
        input: "child-only prompt",
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
    ]);

    const identifiers = await getTracesIdentifierForSession(
      projectId,
      sessionId,
    );
    const tracesBySession = await getTracesBySessionId(projectId, [sessionId]);

    expect(identifiers.map((trace) => trace.id)).toEqual([traceId]);
    expect(tracesBySession).toHaveLength(1);
    expect(tracesBySession[0].id).toEqual(traceId);
    expect(tracesBySession[0].sessionId).toEqual(sessionId);
    expect(tracesBySession[0].input).toEqual("child-only prompt");
  });

  it("should check if trace exists with level filter", async () => {
    const traceId = v4();
    const trace = createTrace({
      id: traceId,
      user_id: "user-1",
      project_id: "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a",
      metadata: { key: "value" },
      release: "1.0.0",
      version: "2.0.0",
    });

    const observations = [
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 1000,
        input: "input",
        output: "output",
        provided_model_name: "model-1",
        level: "ERROR",
      }),
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name-2",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 100000,
        input: "input-2",
        output: "output-2",
        provided_model_name: "model-2",
      }),
    ];

    await createTracesCh([trace]);
    await createObservationsCh(observations);

    const { exists } = await checkTraceExistsAndGetTimestamp({
      projectId,
      traceId,
      timestamp: new Date(),
      filter: [
        {
          type: "stringOptions",
          column: "level",
          operator: "any of",
          value: ["ERROR"],
        },
      ],
      maxTimeStamp: undefined,
    });
    expect(exists).toBe(true);
  });

  it("should check if trace exists with level filter none of", async () => {
    const traceId = v4();
    const trace = createTrace({
      id: traceId,
      user_id: "user-1",
      project_id: "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a",
      metadata: { key: "value" },
      release: "1.0.0",
      version: "2.0.0",
    });

    const observations = [
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 1000,
        input: "input",
        output: "output",
        provided_model_name: "model-1",
        level: "ERROR",
      }),
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name-2",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 100000,
        input: "input-2",
        output: "output-2",
        provided_model_name: "model-2",
      }),
    ];

    await createTracesCh([trace]);
    await createObservationsCh(observations);

    const { exists } = await checkTraceExistsAndGetTimestamp({
      projectId,
      traceId,
      timestamp: new Date(),
      filter: [
        {
          type: "stringOptions",
          column: "level",
          operator: "none of",
          value: ["ERROR"],
        },
      ],
      maxTimeStamp: undefined,
    });
    expect(exists).toBe(false);
  });
  it("should check if trace exists without level filter", async () => {
    const traceId = v4();
    const trace = createTrace({
      id: traceId,
      user_id: "user-1",
      project_id: "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a",
      metadata: { key: "value" },
      release: "1.0.0",
      version: "2.0.0",
    });

    const observations = [
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 1000,
        input: "input",
        output: "output",
        provided_model_name: "model-1",
        level: "ERROR",
      }),
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name-2",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 100000,
        input: "input-2",
        output: "output-2",
        provided_model_name: "model-2",
      }),
    ];

    await createTracesCh([trace]);
    await createObservationsCh(observations);

    const { exists } = await checkTraceExistsAndGetTimestamp({
      projectId,
      traceId,
      timestamp: new Date(),
      filter: [],
      maxTimeStamp: undefined,
    });
    expect(exists).toBe(true);
  });
  it("should check if trace exists with error level count > 0", async () => {
    const traceId = v4();
    const trace = createTrace({
      id: traceId,
      user_id: "user-1",
      project_id: "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a",
      metadata: { key: "value" },
      release: "1.0.0",
      version: "2.0.0",
    });

    const observations = [
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 1000,
        input: "input",
        output: "output",
        provided_model_name: "model-1",
        level: "ERROR",
      }),
      createObservation({
        trace_id: trace.id,
        project_id: trace.project_id,
        name: "observation-name-2",
        end_time: new Date().getTime(),
        start_time: new Date().getTime() - 100000,
        input: "input-2",
        output: "output-2",
        provided_model_name: "model-2",
      }),
    ];

    await createTracesCh([trace]);
    await createObservationsCh(observations);

    const { exists } = await checkTraceExistsAndGetTimestamp({
      projectId,
      traceId,
      timestamp: new Date(),
      filter: [
        {
          type: "number",
          column: "errorCount",
          operator: ">",
          value: 0,
        },
      ],
      maxTimeStamp: undefined,
    });
    expect(exists).toBe(true);
  });

  it.each([
    {
      name: "latency",
      column: "latency",
      observationOverrides: {
        start_time: Date.now() - 15_000,
        end_time: Date.now(),
      },
      matchingValue: 10,
      nonMatchingValue: 20,
    },
    {
      name: "totalCost",
      column: "totalCost",
      observationOverrides: {
        cost_details: { input: 5, output: 10, total: 15 },
      },
      matchingValue: 10,
      nonMatchingValue: 20,
    },
  ])(
    "should check if trace exists with $name filter",
    async ({
      column,
      observationOverrides,
      matchingValue,
      nonMatchingValue,
    }) => {
      const traceId = v4();
      const trace = createTrace({ id: traceId, project_id: projectId });

      await createTracesCh([trace]);
      await createObservationsCh([
        createObservation({
          trace_id: traceId,
          project_id: projectId,
          ...observationOverrides,
        }),
      ]);

      const { exists: shouldExist } = await checkTraceExistsAndGetTimestamp({
        projectId,
        traceId,
        timestamp: new Date(),
        filter: [
          { type: "number", column, operator: ">", value: matchingValue },
        ],
        maxTimeStamp: undefined,
      });
      expect(shouldExist).toBe(true);

      const { exists: shouldNotExist } = await checkTraceExistsAndGetTimestamp({
        projectId,
        traceId,
        timestamp: new Date(),
        filter: [
          {
            type: "number",
            column,
            operator: ">",
            value: nonMatchingValue,
          },
        ],
        maxTimeStamp: undefined,
      });
      expect(shouldNotExist).toBe(false);
    },
  );

  it("should handle timestamp filter in checkTraceExistsAndGetTimestamp", async () => {
    const traceId = v4();
    const trace = createTrace({
      id: traceId,
      user_id: "user-1",
      project_id: "7a88fb47-b4e2-43b8-a06c-a5ce950dc53a",
      metadata: { key: "value" },
      release: "1.0.0",
      version: "2.0.0",
      timestamp: Date.now(),
    });

    await createTracesCh([trace]);

    const { exists } = await checkTraceExistsAndGetTimestamp({
      projectId,
      traceId,
      timestamp: new Date(),
      filter: [
        {
          type: "datetime",
          column: "timestamp",
          operator: ">=",
          value: new Date(Date.now() - 3600000),
        },
      ],
      maxTimeStamp: undefined,
    });
    expect(exists).toBe(true);
  });
});
