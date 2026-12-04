import { describe, expect, it } from "vitest";

import {
  handoverOwnerMissing,
  noAttemptToResume,
  resume,
  handOver,
  startSession,
  type SessionComponentInput,
  type WeighingSession,
} from "./weighing-session";

const OWNER = { operatorId: "op-1", operatorName: "R. Karim" };
const OTHER = { operatorId: "op-2", operatorName: "S. Rahman" };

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

/**
 * A session whose first component is active, whose preconditions are established, and which
 * carries a live measurement. This is the state a browser leaves behind when it is closed.
 */
function interrupted(): WeighingSession {
  const opened = session();
  return {
    ...opened,
    activeChemicalId: "DYE-1180",
    measurement: {
      chemicalId: "DYE-1180",
      isRunning: true,
      updatedAt: "2026-12-04T09:04:00.000Z",
    },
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
}

/** A session whose first component is already weighed, with a record behind it. */
function oneWeighed(): WeighingSession {
  const opened = session();
  return {
    ...opened,
    activeChemicalId: "DYE-1181",
    components: opened.components.map((component) =>
      component.chemicalId === "DYE-1180"
        ? { ...component, state: "WEIGHED" as const, recordId: "record-1" }
        : { ...component, state: "ACTIVE" as const },
    ),
  };
}

function componentOf(
  current: WeighingSession,
  chemicalId: string,
): WeighingSession["components"][number] {
  const found = current.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (found === undefined) {
    throw new Error(`the session has no component ${chemicalId}`);
  }
  return found;
}

describe("resume", () => {
  it("leaves the interrupted component active", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").state).toBe("ACTIVE");
    expect(resumed.activeChemicalId).toBe("DYE-1180");
  });

  it("clears the live measurement", () => {
    const resumed = resume(interrupted());

    expect(resumed.measurement).toBeNull();
  });

  it("clears the identity of the interrupted attempt", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
    expect(
      componentOf(resumed, "DYE-1180").preconditions.identity
        .verifiedChemicalId,
    ).toBeNull();
  });

  it("clears the lot of the interrupted attempt", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").preconditions.lot.state).toBe(
      "UNCONFIRMED",
    );
    expect(componentOf(resumed, "DYE-1180").preconditions.lot.lot).toBeNull();
  });

  it("clears the container of the interrupted attempt", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").preconditions.container.state).toBe(
      "UNCONFIRMED",
    );
    expect(
      componentOf(resumed, "DYE-1180").preconditions.container.containerId,
    ).toBeNull();
  });

  it("keeps the component's identity in the recipe", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").chemicalId).toBe("DYE-1180");
    expect(componentOf(resumed, "DYE-1180").name).toBe("Blue RSPL");
    expect(componentOf(resumed, "DYE-1180").sequence).toBe(1);
  });

  it("writes no record id", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1180").recordId).toBeNull();
  });

  it("leaves every other component exactly as it was", () => {
    const resumed = resume(interrupted());

    expect(componentOf(resumed, "DYE-1181").state).toBe("PENDING");
    expect(componentOf(resumed, "DYE-1181").preconditions.lot.state).toBe(
      "UNCONFIRMED",
    );
  });

  it("leaves a confirmed component weighed, with its record", () => {
    const resumed = resume(oneWeighed());

    expect(componentOf(resumed, "DYE-1180").state).toBe("WEIGHED");
    expect(componentOf(resumed, "DYE-1180").recordId).toBe("record-1");
  });

  it("resets the component in progress and leaves the confirmed one alone", () => {
    const resumed = resume(oneWeighed());

    expect(componentOf(resumed, "DYE-1181").state).toBe("ACTIVE");
    expect(componentOf(resumed, "DYE-1181").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
    expect(componentOf(resumed, "DYE-1180").recordId).toBe("record-1");
  });

  it("is refused when no component is in progress", () => {
    const opened = session();

    expect(() => resume(opened)).toThrow(noAttemptToResume("session-1", null));
  });

  it("is refused with the session and the active component in the details", () => {
    const opened = session();

    try {
      resume(opened);
      expect.unreachable("the resume should have been refused");
    } catch (error) {
      expect(error).toMatchObject({
        code: "NO_ATTEMPT_TO_RESUME",
        status: 409,
        details: { sessionId: "session-1", activeChemicalId: null },
      });
    }
  });

  it("is refused when the component in progress is already weighed", () => {
    const finished: WeighingSession = {
      ...oneWeighed(),
      activeChemicalId: "DYE-1180",
      components: oneWeighed().components.map((component) =>
        component.chemicalId === "DYE-1180"
          ? { ...component, state: "WEIGHED" as const }
          : { ...component, state: "PENDING" as const },
      ),
    };

    // There is no interrupted attempt to restart: the last weighing was confirmed before the
    // browser closed.
    expect(() => resume(finished)).toThrow(
      noAttemptToResume("session-1", "DYE-1180"),
    );
  });

  it("is refused when the active component is not in the recipe", () => {
    const broken: WeighingSession = {
      ...interrupted(),
      activeChemicalId: "DYE-9999",
    };

    expect(() => resume(broken)).toThrow(
      noAttemptToResume("session-1", "DYE-9999"),
    );
  });

  it("leaves the session's owner alone", () => {
    const resumed = resume(interrupted());

    expect(resumed.operatorId).toBe("op-1");
    expect(resumed.operatorName).toBe("R. Karim");
  });

  it("leaves the session's batch alone", () => {
    const resumed = resume(interrupted());

    expect(resumed.batchId).toBe("B-24187");
    expect(resumed.sessionId).toBe("session-1");
    expect(resumed.status).toBe("ACTIVE");
  });

  it("does not change the session's started-at moment", () => {
    const resumed = resume(interrupted());

    expect(resumed.startedAt).toBe("2026-12-04T09:00:00.000Z");
  });

  it("leaves the session's components in recipe order", () => {
    const resumed = resume(interrupted());

    expect(resumed.components.map((component) => component.sequence)).toEqual([
      1, 2,
    ]);
  });

  it("clears the override of the interrupted attempt", () => {
    const overridden: WeighingSession = {
      ...interrupted(),
      components: interrupted().components.map((component) =>
        component.chemicalId === "DYE-1180"
          ? {
              ...component,
              override: {
                supervisorId: "sup-1",
                supervisorName: "S. Rahman",
                reason: "Customer approved the short weight",
                authorizedAt: "2026-12-04T09:03:00.000Z",
                netMg: 1_230_000,
              },
            }
          : component,
      ),
    };

    expect(componentOf(resume(overridden), "DYE-1180").override).toBeNull();
  });
});

describe("handOver", () => {
  it("gives the session to the new operator", () => {
    const handed = handOver(interrupted(), OTHER);

    expect(handed.operatorId).toBe("op-2");
    expect(handed.operatorName).toBe("S. Rahman");
  });

  it("touches no component", () => {
    const before = interrupted();
    const handed = handOver(before, OTHER);

    expect(handed.components).toEqual(before.components);
  });

  it("keeps the active component active", () => {
    const handed = handOver(interrupted(), OTHER);

    expect(handed.activeChemicalId).toBe("DYE-1180");
    expect(componentOf(handed, "DYE-1180").state).toBe("ACTIVE");
  });

  it("keeps the live measurement", () => {
    const handed = handOver(interrupted(), OTHER);

    expect(handed.measurement).not.toBeNull();
  });

  it("keeps the batch and the session id", () => {
    const handed = handOver(interrupted(), OTHER);

    expect(handed.batchId).toBe("B-24187");
    expect(handed.sessionId).toBe("session-1");
  });

  it("is refused for an operator with no id", () => {
    expect(() =>
      handOver(interrupted(), { operatorId: "  ", operatorName: "Nobody" }),
    ).toThrow(handoverOwnerMissing());
  });

  it("is refused with 401 for an operator with no id", () => {
    try {
      handOver(interrupted(), { operatorId: "", operatorName: "Nobody" });
      expect.unreachable("the handover should have been refused");
    } catch (error) {
      expect(error).toMatchObject({
        code: "HANDOVER_OWNER_MISSING",
        status: 401,
      });
    }
  });
});
