import { joinTableCoreAndMetrics } from "./joinTableCoreAndMetrics";

describe("joinTableCoreAndMetrics", () => {
  it("merges metrics fields into core rows", () => {
    const result = joinTableCoreAndMetrics(
      [{ id: "session-1", environment: "litefuse-local" }],
      [{ id: "session-1", totalCost: 3 }],
    );

    expect(result).toEqual({
      status: "success",
      rows: [
        {
          id: "session-1",
          environment: "litefuse-local",
          totalCost: 3,
        },
      ],
    });
  });

  it("preserves selected core fields when metrics contain duplicate fields", () => {
    const result = joinTableCoreAndMetrics(
      [{ id: "session-1", environment: "litefuse-local", countTraces: 1 }],
      [{ id: "session-1", environment: "default", sessionDuration: 30 }],
      { preserveCoreKeys: ["environment"] },
    );

    expect(result.rows?.[0]).toEqual({
      id: "session-1",
      environment: "litefuse-local",
      countTraces: 1,
      sessionDuration: 30,
    });
  });
});
