import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  completeSession,
  isFinishedComponent,
  outstandingComponents,
  sessionNotCompletable,
  startSession,
  weighingRecordMissing,
  type SessionComponent,
  type SessionComponentInput,
  type WeighingSession,
} from "./weighing-session";

const OWNER = { operatorId: "op-1", operatorName: "R. Karim" };

/** The B-24187 recipe, in recipe order. */
function components(): SessionComponentInput[] {
  return [
    {
      chemicalId: "DYE-1180",
      name: "Blue RSPL",
      kind: "DYE",
      sequence: 1,
      targetMg: 1_240_000,
      toleranceMg: 6_000,
      proposedLot: "2026-0387",
    },
    {
      chemicalId: "DYE-1181",
      name: "Red RB",
      kind: "DYE",
      sequence: 2,
      targetMg: 386_000,
      toleranceMg: 2_000,
      proposedLot: "2026-0388",
    },
    {
      chemicalId: "AUX-0101",
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      sequence: 3,
      targetMg: 24_000_000,
      toleranceMg: 120_000,
      proposedLot: "2026-0389",
    },
  ];
}

function session(): WeighingSession {
  return startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: OWNER,
    startedAt: "2026-12-04T09:00:00.000Z",
    components: components(),
  });
}

/** A session in which every component is finished, with the given states. */
function finishedSession(
  states: Partial<Record<string, SessionComponent["state"]>> = {},
): WeighingSession {
  const started = session();
  return {
    ...started,
    components: started.components.map((component) => ({
      ...component,
      state: states[component.chemicalId] ?? "WEIGHED",
      recordId: `rec-${component.chemicalId}`,
    })),
  };
}

/** A session with four of five components weighed. */
function fourOfFive(): WeighingSession {
  const started = session();
  return {
    ...started,
    components: started.components.map((component, index) =>
      index < 2
        ? { ...component, state: "WEIGHED" as const, recordId: "rec-1" }
        : component,
    ),
  };
}

async function expectAppError(action: () => unknown): Promise<AppError> {
  try {
    await action();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error("the action was expected to be refused");
}

describe("completing a weighing session", () => {
  it("completes the session when every component is weighed", () => {
    const completed = completeSession(
      finishedSession(),
      "2026-12-04T09:41:00.000Z",
    );

    expect(completed.status).toBe("COMPLETED");
  });

  it("says when the batch was completed", () => {
    const completed = completeSession(
      finishedSession(),
      "2026-12-04T09:41:00.000Z",
    );

    expect(completed.completedAt).toBe("2026-12-04T09:41:00.000Z");
  });

  it("completes a session whose last component was overridden", () => {
    // An overridden component counts as weighed: the supervisor accepted it, so the work is done.
    const completed = completeSession(
      finishedSession({ "AUX-0101": "OVERRIDDEN" }),
      "2026-12-04T09:41:00.000Z",
    );

    expect(completed.status).toBe("COMPLETED");
  });

  it("refuses while a component is still outstanding", async () => {
    const error = await expectAppError(() =>
      completeSession(fourOfFive(), "2026-12-04T09:41:00.000Z"),
    );

    expect(error.code).toBe("SESSION_NOT_COMPLETABLE");
  });

  it("names the outstanding components in the refusal", async () => {
    const error = await expectAppError(() =>
      completeSession(fourOfFive(), "2026-12-04T09:41:00.000Z"),
    );

    const outstanding = error.details["outstandingComponents"] as {
      chemicalId: string;
    }[];
    expect(outstanding.map((entry) => entry.chemicalId)).toEqual(["AUX-0101"]);
  });

  it("refuses with a 409, because the work is not done rather than wrong", async () => {
    const error = await expectAppError(() =>
      completeSession(fourOfFive(), "2026-12-04T09:41:00.000Z"),
    );

    expect(error.status).toBe(409);
  });

  it("says which components are outstanding, in recipe order", async () => {
    const error = await expectAppError(() =>
      completeSession(fourOfFive(), "2026-12-04T09:41:00.000Z"),
    );

    const outstanding = error.details["outstandingComponents"] as {
      sequence: number;
    }[];
    expect(outstanding.map((entry) => entry.sequence)).toEqual([3]);
  });

  it("completes the same session again without changing it", () => {
    const completed = completeSession(
      finishedSession(),
      "2026-12-04T09:41:00.000Z",
    );

    const again = completeSession(completed, "2026-12-04T10:00:00.000Z");

    expect(again.completedAt).toBe("2026-12-04T09:41:00.000Z");
  });

  it("clears the live measurement, which means nothing once the batch is done", () => {
    const started = session();
    const withMeasurement = {
      ...started,
      activeChemicalId: "AUX-0101",
      measurement: {
        chemicalId: "AUX-0101",
        isRunning: true,
        updatedAt: "2026-12-04T09:40:00.000Z",
      },
    };

    const completed = completeSession(
      finishedSession(),
      "2026-12-04T09:41:00.000Z",
    );

    expect(completed.measurement).toBeNull();
    expect(withMeasurement.measurement).not.toBeNull();
  });
});

describe("a session that has not been completed", () => {
  it("has no moment of completion", () => {
    expect(session().completedAt).toBeNull();
  });

  it("is active", () => {
    expect(session().status).toBe("ACTIVE");
  });
});

describe("the outstanding components of a session", () => {
  it("are the ones that are not finished", () => {
    const outstanding = outstandingComponents(fourOfFive());

    expect(outstanding.map((entry) => entry.chemicalId)).toEqual(["AUX-0101"]);
  });

  it("are empty when everything is weighed", () => {
    expect(outstandingComponents(finishedSession())).toEqual([]);
  });

  it("count an overridden component as finished", () => {
    const outstanding = outstandingComponents(
      finishedSession({ "AUX-0101": "OVERRIDDEN" }),
    );

    expect(outstanding).toEqual([]);
  });

  it("count an active component as outstanding", () => {
    const started = session();
    const withActive = {
      ...started,
      components: started.components.map((component) =>
        component.chemicalId === "DYE-1180"
          ? { ...component, state: "ACTIVE" as const }
          : component,
      ),
    };

    expect(outstandingComponents(withActive)).toHaveLength(3);
  });
});

describe("a finished component", () => {
  it("is one that was weighed", () => {
    expect(isFinishedComponent({ state: "WEIGHED" } as SessionComponent)).toBe(
      true,
    );
  });

  it("is one that was overridden", () => {
    expect(
      isFinishedComponent({ state: "OVERRIDDEN" } as SessionComponent),
    ).toBe(true);
  });

  it("is not one that is pending or active", () => {
    expect(isFinishedComponent({ state: "PENDING" } as SessionComponent)).toBe(
      false,
    );
    expect(isFinishedComponent({ state: "ACTIVE" } as SessionComponent)).toBe(
      false,
    );
  });
});

describe("the refusals of the completion", () => {
  it("say which components are still to be weighed", () => {
    const error = sessionNotCompletable("session-1", "B-24187", [
      {
        chemicalId: "AUX-0101",
        name: "Sodium Sulphate",
        sequence: 3,
        state: "PENDING",
      } as SessionComponent,
    ]);

    expect(error.code).toBe("SESSION_NOT_COMPLETABLE");
    expect(error.details["outstandingComponents"]).toHaveLength(1);
  });

  it("say which component has no weighing record", () => {
    const error = weighingRecordMissing("session-1", "AUX-0101");

    expect(error.code).toBe("WEIGHING_RECORD_MISSING");
    expect(error.details["chemicalId"]).toBe("AUX-0101");
    expect(error.status).toBe(409);
  });
});
