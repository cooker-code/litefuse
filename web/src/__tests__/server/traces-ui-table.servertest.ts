import { v4 } from "uuid";
import {
  createEvent,
  createObservationsCh,
  createTracesCh,
  dorisClient,
  formatDataForDoris,
} from "@langfuse/shared/src/server";
import { createObservation, createTrace } from "@langfuse/shared/src/server";
import {
  getTracesTable,
  type TracesTableUiReturnType,
  type EventRecordInsertType,
  type ObservationRecordInsertType,
  type TraceRecordInsertType,
} from "@langfuse/shared/src/server";
import { type FilterState } from "@langfuse/shared";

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

describe("Traces table API test", () => {
  it("should use child observation session id when the root event session id is empty", async () => {
    const project_id = v4();
    const trace_id = v4();
    const session_id = v4();
    const root_span_id = v4();
    const prompt_span_id = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: root_span_id,
        span_id: root_span_id,
        trace_id,
        project_id,
        parent_span_id: "",
        name: "turn/start",
        trace_name: "codex turn",
        type: "SPAN",
        session_id: null,
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
      createEvent({
        id: prompt_span_id,
        span_id: prompt_span_id,
        trace_id,
        project_id,
        parent_span_id: root_span_id,
        name: "codex.user_prompt",
        trace_name: "codex turn",
        type: "GENERATION",
        session_id,
        start_time: now + 500,
        end_time: now + 1000,
        created_at: now + 500,
        updated_at: now + 500,
        event_ts: now + 500,
      }),
    ]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 1,
      page: 0,
    });

    expect(tableRows).toHaveLength(1);
    expect(tableRows[0].id).toEqual(trace_id);
    expect(tableRows[0].sessionId).toEqual(session_id);
  });

  it("should list child-only traces that carry a session id", async () => {
    const project_id = v4();
    const trace_id = v4();
    const session_id = v4();
    const missing_root_span_id = v4();
    const prompt_span_id = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: prompt_span_id,
        span_id: prompt_span_id,
        trace_id,
        project_id,
        parent_span_id: missing_root_span_id,
        name: "codex.user_prompt",
        trace_name: "codex.user_prompt",
        type: "GENERATION",
        session_id,
        input: "child-only prompt",
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
    ]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 1,
      page: 0,
    });

    expect(tableRows).toHaveLength(1);
    expect(tableRows[0].id).toEqual(trace_id);
    expect(tableRows[0].sessionId).toEqual(session_id);
  });

  it("should hide Codex internal persistence traces that have no semantic agent event", async () => {
    const project_id = v4();
    const trace_id = v4();
    const root_span_id = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: root_span_id,
        span_id: root_span_id,
        trace_id,
        project_id,
        parent_span_id: "",
        name: "persist_rollout_items",
        trace_name: "",
        type: "SPAN",
        input: null,
        output: null,
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
    ]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 10,
      page: 0,
    });

    expect(tableRows).toHaveLength(0);
  });

  it("should use a semantic Codex prompt row as the visible trace name when the root is internal", async () => {
    const project_id = v4();
    const trace_id = v4();
    const session_id = v4();
    const root_span_id = v4();
    const prompt_span_id = v4();
    const now = Date.now();

    await createEventsFull([
      createEvent({
        id: root_span_id,
        span_id: root_span_id,
        trace_id,
        project_id,
        parent_span_id: "",
        name: "persist_rollout_items",
        trace_name: "",
        type: "SPAN",
        session_id: null,
        input: null,
        output: null,
        start_time: now,
        end_time: now + 1000,
        created_at: now,
        updated_at: now,
        event_ts: now,
      }),
      createEvent({
        id: prompt_span_id,
        span_id: prompt_span_id,
        trace_id,
        project_id,
        parent_span_id: root_span_id,
        name: "codex.user_prompt",
        trace_name: "",
        type: "GENERATION",
        session_id,
        input: "summarize a useful trace",
        output: null,
        start_time: now + 100,
        end_time: now + 1000,
        created_at: now + 100,
        updated_at: now + 100,
        event_ts: now + 100,
      }),
    ]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 10,
      page: 0,
    });

    expect(tableRows).toHaveLength(1);
    expect(tableRows[0].id).toEqual(trace_id);
    expect(tableRows[0].name).toEqual("codex.user_prompt");
    expect(tableRows[0].sessionId).toEqual(session_id);
  });

  it("should get a correct trace without observation", async () => {
    const project_id = v4();
    const trace_id = v4();

    const trace = createTrace({ id: trace_id, project_id });
    await createTracesCh([trace]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 1,
      page: 0,
    });

    expect(tableRows).toHaveLength(1);
    expect(tableRows[0].id).toEqual(trace_id);
    expect(tableRows[0].projectId).toEqual(project_id);
    expect(tableRows[0].tags.sort()).toEqual(trace.tags.sort());
    expect(tableRows[0].name).toEqual(trace.name);
    expect(tableRows[0].bookmarked).toEqual(trace.bookmarked);
    expect(tableRows[0].release).toEqual(trace.release);
    expect(tableRows[0].version).toEqual(trace.version);
    expect(tableRows[0].userId).toEqual(trace.user_id);
    expect(tableRows[0].sessionId).toEqual(trace.session_id);
    expect(tableRows[0].public).toEqual(trace.public);
  });

  it("#5274: should get a traces in expected default order", async () => {
    const project_id = v4();
    const trace_id = v4();

    // Trace1 happened after Trace2, but Trace2 got updated.
    const trace1 = createTrace({
      id: `${trace_id}-1`,
      project_id,
      timestamp: new Date().getTime(),
      event_ts: new Date().getTime(),
    });
    const trace2 = createTrace({
      id: `${trace_id}-2`,
      project_id,
      timestamp: new Date().getTime() - 5000,
      event_ts: new Date().getTime() + 5000,
    });
    await createTracesCh([trace1, trace2]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: { column: "timestamp", order: "DESC" },
      limit: 2,
      page: 0,
    });

    expect(tableRows).toHaveLength(2);
    expect(tableRows[0].id).toEqual(`${trace_id}-1`);
    expect(tableRows[1].id).toEqual(`${trace_id}-2`);
  });

  it("should get a correct trace with observations", async () => {
    const project_id = v4();
    const trace_id = v4();

    const trace = createTrace({ id: trace_id, project_id });
    await createTracesCh([trace]);

    const obs1 = createObservation({ trace_id, project_id });
    const obs2 = createObservation({ trace_id, project_id });
    await createObservationsCh([obs1, obs2]);

    const tableRows = await getTracesTable({
      projectId: project_id,
      filter: [],
      searchQuery: undefined,
      orderBy: undefined,
      limit: 1,
      page: 0,
    });

    expect(tableRows).toHaveLength(1);
    expect(tableRows[0].id).toEqual(trace_id);
    expect(tableRows[0].projectId).toEqual(project_id);
    expect(tableRows[0].tags.sort()).toEqual(trace.tags.sort());
    expect(tableRows[0].name).toEqual(trace.name);
    expect(tableRows[0].bookmarked).toEqual(trace.bookmarked);
    expect(tableRows[0].release).toEqual(trace.release);
    expect(tableRows[0].version).toEqual(trace.version);
    expect(tableRows[0].userId).toEqual(trace.user_id);
    expect(tableRows[0].sessionId).toEqual(trace.session_id);
    expect(tableRows[0].public).toEqual(trace.public);
  });

  type TestCase = {
    traceInput: Partial<TraceRecordInsertType>;
    observationInput: Partial<ObservationRecordInsertType>[];
    filterstate: FilterState;
    expected: Partial<TracesTableUiReturnType>[];
  };

  [
    {
      traceInput: {},
      observationInput: [
        { cost_details: { total: 100 } },
        { cost_details: { total: 200 } },
      ],
      filterstate: [
        {
          column: "totalCost",
          operator: ">" as const,
          value: 100000,
          type: "number" as const,
        },
      ],
      expected: [],
    },
    {
      traceInput: {},
      observationInput: [
        { usage_details: { total: 100 } },
        { usage_details: { total: 200 } },
      ],
      filterstate: [
        {
          column: "totalTokens",
          operator: ">" as const,
          value: 3456789,
          type: "number" as const,
        },
      ],
      expected: [],
    },
    {
      traceInput: {},
      observationInput: [],
      filterstate: [
        {
          column: "id",
          operator: "=" as const,
          value: "some-id",
          type: "string" as const,
        },
      ],
      expected: [],
    },
    {
      traceInput: {},
      observationInput: [],
      filterstate: [
        {
          column: "Latency (s)",
          operator: ">" as const,
          value: 5_000_000, // Verify that we can pass large values
          type: "number" as const,
        },
      ],
      expected: [],
    },
  ].forEach(async (testConfig: TestCase) => {
    it(`should get a correct trace with filters ${JSON.stringify(testConfig)}`, async () => {
      const project_id = v4();
      const trace_id = v4();

      const trace = createTrace({
        id: trace_id,
        project_id,
        ...testConfig.traceInput,
      });
      await createTracesCh([trace]);

      expect(testConfig.observationInput.length).not.toBeGreaterThan(2);

      const obs1 = createObservation({
        trace_id,
        project_id,
        ...(testConfig.observationInput.length > 0
          ? testConfig.observationInput[0]
          : {}),
      });
      const obs2 = createObservation({
        trace_id,
        project_id,
        ...(testConfig.observationInput.length > 1
          ? testConfig.observationInput[1]
          : {}),
      });
      await createObservationsCh([obs1, obs2]);

      const tableRows = await getTracesTable({
        projectId: project_id,
        filter: testConfig.filterstate,
        searchQuery: undefined,
        orderBy: undefined,
        limit: 1,
        page: 0,
      });

      expect(tableRows).toHaveLength(testConfig.expected.length);
      testConfig.expected.forEach((expectedTrace, index) => {
        if (expectedTrace.id !== undefined) {
          expect(tableRows[index].id).toEqual(expectedTrace.id);
        }
        if (expectedTrace.projectId !== undefined) {
          expect(tableRows[index].projectId).toEqual(expectedTrace.projectId);
        }
        if (expectedTrace.tags !== undefined) {
          expect(tableRows[index].tags).toEqual(expectedTrace.tags);
        }
        if (expectedTrace.name !== undefined) {
          expect(tableRows[index].name).toEqual(expectedTrace.name);
        }
        if (expectedTrace.bookmarked !== undefined) {
          expect(tableRows[index].bookmarked).toEqual(expectedTrace.bookmarked);
        }
        if (expectedTrace.release !== undefined) {
          expect(tableRows[index].release).toEqual(expectedTrace.release);
        }
        if (expectedTrace.version !== undefined) {
          expect(tableRows[index].version).toEqual(expectedTrace.version);
        }
        if (expectedTrace.userId !== undefined) {
          expect(tableRows[index].userId).toEqual(expectedTrace.userId);
        }
        if (expectedTrace.sessionId !== undefined) {
          expect(tableRows[index].sessionId).toEqual(expectedTrace.sessionId);
        }
        if (expectedTrace.public !== undefined) {
          expect(tableRows[index].public).toEqual(expectedTrace.public);
        }
      });
    });
  });
});
