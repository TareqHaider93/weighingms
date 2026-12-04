import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  componentAlreadyWeighed,
  noAttemptToQuit,
  quitComponent,
  recordWeighing,
  startSession,
  weighingRecordExists,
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

/** A session with the first component active and its preconditions established. */
function readySession(): WeighingSession {
  const opened = session();
  const active = {
    ...opened,
    activeChemicalId: "DYE-1180",
    components: opened.components.map((component) =>
      component.chemicalId === "DYE-1180"
        ? {
            ...component,
            state: "ACTIVE" as const,
            preconditions: {
              identity: {
                state: "VERIFIED" as const,
                verifiedChemicalId: "DYE-1180",
              },
              lot: { state: "CONFIRMED" as const, lot: "2026-0387" },
              container: {
                state: "CONFIRMED" as const,
                containerId: "C-12",
                tag: "CT-C-12",
                type: "BUCKET",
                tareMg: 214_000,
              },
            },
          }
        : component,
    ),
  };
  return active;
}

async function expectAppError(action: () => unknown): Promise<AppError> {
  try {
    await action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error("expected the call to throw");
}

describe("recording a weighing", () => {
  it("marks the component WEIGHED", () => {
    const recorded = recordWeighing(readySession(), "DYE-1180", "rec-1");

    const component = recorded.components.find(
      (entry) => entry.chemicalId === "DYE-1180",
    );
    expect(component?.state).toBe("WEIGHED");
  });

  it("gives the component the id of its record", () => {
    const recorded = recordWeighing(readySession(), "DYE-1180", "rec-1");

    const component = recorded.components.find(
      (entry) => entry.chemicalId === "DYE-1180",
    );
    expect(component?.recordId).toBe("rec-1");
  });

  it("leaves the other components exactly as they were", () => {
    const recorded = recordWeighing(readySession(), "DYE-1180", "rec-1");

    const other = recorded.components.find(
      (entry) => entry.chemicalId === "DYE-1181",
    );
    expect(other?.state).toBe("PENDING");
    expect(other?.recordId).toBeNull();
  });

  it("clears the live measurement, because the reading is in the record now", () => {
    const measured: WeighingSession = {
      ...readySession(),
      measurement: {
        chemicalId: "DYE-1180",
        isRunning: true,
        updatedAt: "2026-12-04T09:10:00.000Z",
      },
    };

    const recorded = recordWeighing(measured, "DYE-1180", "rec-1");

    expect(recorded.measurement).toBeNull();
  });

  it("keeps the session open and bound to its batch and operator", () => {
    const recorded = recordWeighing(readySession(), "DYE-1180", "rec-1");

    expect(recorded.status).toBe("ACTIVE");
    expect(recorded.batchId).toBe("B-24187");
    expect(recorded.operatorId).toBe("op-1");
  });

  it("refuses a component that already has a record", async () => {
    const recorded = recordWeighing(readySession(), "DYE-1180", "rec-1");

    const error = await expectAppError(() =>
      recordWeighing(recorded, "DYE-1180", "rec-2"),
    );

    expect(error.code).toBe("WEIGHING_RECORD_EXISTS");
    expect(error.status).toBe(409);
    expect(error.details["recordId"]).toBe("rec-1");
  });

  it("refuses a component that is not the active one", async () => {
    const error = await expectAppError(() =>
      recordWeighing(readySession(), "DYE-1181", "rec-1"),
    );

    expect(error.code).toBe("COMPONENT_NOT_ACTIVE");
  });

  it("refuses a component that is not in the recipe", async () => {
    const error = await expectAppError(() =>
      recordWeighing(readySession(), "DYE-9999", "rec-1"),
    );

    expect(error.code).toBe("COMPONENT_NOT_FOUND");
  });
});

describe("quitting a component", () => {
  it("puts the component back to PENDING", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    const component = quit.components.find(
      (entry) => entry.chemicalId === "DYE-1180",
    );
    expect(component?.state).toBe("PENDING");
  });

  it("resets the measurement", () => {
    const measured: WeighingSession = {
      ...readySession(),
      measurement: {
        chemicalId: "DYE-1180",
        isRunning: true,
        updatedAt: "2026-12-04T09:10:00.000Z",
      },
    };

    const quit = quitComponent(measured, "DYE-1180");

    expect(quit.measurement).toBeNull();
  });

  it("resets the verification, because the attempt is over", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    const component = quit.components.find(
      (entry) => entry.chemicalId === "DYE-1180",
    );
    expect(component?.preconditions.identity.state).toBe("UNVERIFIED");
    expect(component?.preconditions.lot.state).toBe("UNCONFIRMED");
    expect(component?.preconditions.container.state).toBe("UNCONFIRMED");
  });

  it("leaves no record behind", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    const component = quit.components.find(
      (entry) => entry.chemicalId === "DYE-1180",
    );
    expect(component?.recordId).toBeNull();
  });

  it("does not leave the batch", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    expect(quit.status).toBe("ACTIVE");
    expect(quit.batchId).toBe("B-24187");
    expect(quit.operatorId).toBe("op-1");
  });

  it("leaves the other components exactly as they were", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    const other = quit.components.find(
      (entry) => entry.chemicalId === "DYE-1181",
    );
    expect(other?.state).toBe("PENDING");
    expect(other?.preconditions.identity.state).toBe("UNVERIFIED");
  });

  it("keeps the component in the session", () => {
    const quit = quitComponent(readySession(), "DYE-1180");

    expect(quit.components).toHaveLength(2);
    expect(quit.activeChemicalId).toBe("DYE-1180");
  });

  it("refuses a component that is not the active one", async () => {
    const error = await expectAppError(() =>
      quitComponent(readySession(), "DYE-1181"),
    );

    expect(error.code).toBe("NO_ATTEMPT_TO_QUIT");
    expect(error.status).toBe(409);
  });

  it("refuses a component that is not in the recipe", async () => {
    const error = await expectAppError(() =>
      quitComponent(readySession(), "DYE-9999"),
    );

    expect(error.code).toBe("COMPONENT_NOT_FOUND");
  });

  it("refuses a component that has already been weighed", async () => {
    const weighed = recordWeighing(readySession(), "DYE-1180", "rec-1");

    const error = await expectAppError(() =>
      quitComponent(weighed, "DYE-1180"),
    );

    expect(error.code).toBe("COMPONENT_ALREADY_WEIGHED");
    expect(error.status).toBe(409);
  });

  it("changes nothing when the quit is refused", async () => {
    const before = readySession();

    await expectAppError(() => quitComponent(before, "DYE-1181"));

    expect(before.components).toEqual(readySession().components);
    expect(before.activeChemicalId).toBe("DYE-1180");
  });
});

describe("the typed refusals", () => {
  it("names the record that already exists", () => {
    const error = weighingRecordExists("session-1", "DYE-1180", "rec-1");

    expect(error.code).toBe("WEIGHING_RECORD_EXISTS");
    expect(error.status).toBe(409);
    expect(error.details["recordId"]).toBe("rec-1");
  });

  it("names a component that has already been weighed", () => {
    const error = componentAlreadyWeighed("session-1", "DYE-1180", "rec-1");

    expect(error.code).toBe("COMPONENT_ALREADY_WEIGHED");
    expect(error.details["recordId"]).toBe("rec-1");
  });

  it("names a quit with nothing to abandon", () => {
    const error = noAttemptToQuit("session-1", "DYE-1181", "DYE-1180");

    expect(error.code).toBe("NO_ATTEMPT_TO_QUIT");
    expect(error.details["activeChemicalId"]).toBe("DYE-1180");
  });
});
