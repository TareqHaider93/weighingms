import { describe, expect, it } from "vitest";

import {
  applyOverride,
  overrideReasonMissing,
  overrideNotPending,
  startSession,
  type SessionComponent,
  type WeighingSession,
} from "./weighing-session";

const COMPONENTS = [
  {
    chemicalId: "DYE-4471",
    name: "Remazol Yellow RGB",
    kind: "DYE",
    sequence: 1,
    targetMg: 94_000,
    toleranceMg: 500,
    proposedLot: "2026-0387",
  },
] as const;

function session(): WeighingSession {
  return startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: "2026-12-04T09:00:00.000Z",
    components: COMPONENTS,
  });
}

/** A session with the component active and every precondition established. */
function activeSession(): WeighingSession {
  const opened = session();
  return {
    ...opened,
    activeChemicalId: "DYE-4471",
    components: opened.components.map((component): SessionComponent => ({
      ...component,
      state: "ACTIVE",
      preconditions: {
        identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
        lot: { state: "CONFIRMED", lot: "2026-0387" },
        container: {
          state: "CONFIRMED",
          containerId: "C-12",
          tag: "CT-C-12",
          type: "BUCKET",
          tareMg: 214_000,
        },
      },
    })),
  };
}

const AUTHORISATION = {
  supervisorId: "sup-1",
  supervisorName: "S. Rahman",
  reason: "Customer approved the short weight",
  authorizedAt: "2026-12-04T09:30:00.000Z",
  netMg: 92_000,
};

describe("applyOverride", () => {
  it("puts the component in the state OVERRIDDEN", () => {
    const changed = applyOverride(activeSession(), "DYE-4471", AUTHORISATION);

    expect(changed.components[0]?.state).toBe("OVERRIDDEN");
  });

  it("stores the supervisor, the reason, the time and the reading", () => {
    const changed = applyOverride(activeSession(), "DYE-4471", AUTHORISATION);

    expect(changed.components[0]?.override).toEqual(AUTHORISATION);
  });

  it("leaves the other components untouched", () => {
    const changed = applyOverride(activeSession(), "DYE-4471", AUTHORISATION);

    expect(changed.components).toHaveLength(1);
    expect(changed.activeChemicalId).toBe("DYE-4471");
  });

  it("keeps the preconditions of the component", () => {
    const changed = applyOverride(activeSession(), "DYE-4471", AUTHORISATION);

    expect(changed.components[0]?.preconditions.lot).toEqual({
      state: "CONFIRMED",
      lot: "2026-0387",
    });
  });

  it("is refused for a blank reason", () => {
    expect(() =>
      applyOverride(activeSession(), "DYE-4471", {
        ...AUTHORISATION,
        reason: "   ",
      }),
    ).toThrow(overrideReasonMissing("DYE-4471"));
  });

  it("is refused for an empty reason", () => {
    expect(() =>
      applyOverride(activeSession(), "DYE-4471", {
        ...AUTHORISATION,
        reason: "",
      }),
    ).toThrow(overrideReasonMissing("DYE-4471"));
  });

  it("is refused for a component that is not the active one", () => {
    const opened = session();

    expect(() => applyOverride(opened, "DYE-4471", AUTHORISATION)).toThrow();
  });

  it("is refused for a component that is already weighed", () => {
    const weighed: WeighingSession = {
      ...activeSession(),
      components: activeSession().components.map(
        (component): SessionComponent => ({
          ...component,
          state: "WEIGHED",
        }),
      ),
    };

    expect(() => applyOverride(weighed, "DYE-4471", AUTHORISATION)).toThrow(
      overrideNotPending("DYE-4471", "WEIGHED"),
    );
  });

  it("is refused for a component that is already overridden", () => {
    const overridden: WeighingSession = {
      ...activeSession(),
      components: activeSession().components.map(
        (component): SessionComponent => ({
          ...component,
          state: "OVERRIDDEN",
          override: AUTHORISATION,
        }),
      ),
    };

    expect(() => applyOverride(overridden, "DYE-4471", AUTHORISATION)).toThrow(
      overrideNotPending("DYE-4471", "OVERRIDDEN"),
    );
  });

  it("is refused for a component that is not in the recipe", () => {
    expect(() =>
      applyOverride(activeSession(), "DYE-1180", AUTHORISATION),
    ).toThrow();
  });
});

describe("a component without an override", () => {
  it("carries no override", () => {
    expect(session().components[0]?.override).toBeNull();
  });
});

describe("overrideReasonMissing", () => {
  it("names the component and says a reason is needed", () => {
    const error = overrideReasonMissing("DYE-4471");

    expect(error.code).toBe("OVERRIDE_REASON_MISSING");
    expect(error.status).toBe(400);
    expect(error.details).toEqual({ chemicalId: "DYE-4471" });
  });
});

describe("overrideNotPending", () => {
  it("names the component and the state that forbids it", () => {
    const error = overrideNotPending("DYE-4471", "WEIGHED");

    expect(error.code).toBe("OVERRIDE_NOT_PENDING");
    expect(error.status).toBe(409);
    expect(error.details).toEqual({ chemicalId: "DYE-4471", state: "WEIGHED" });
  });
});
