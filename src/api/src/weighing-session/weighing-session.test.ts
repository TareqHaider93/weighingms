import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  activeComponent,
  componentNotFound,
  componentNotSelectable,
  isComponentState,
  isSessionStatus,
  recordMeasurement,
  selectComponent,
  sessionNotFound,
  sessionOwnedByAnotherOperator,
  startSession,
  suggestedComponent,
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

/** A session in which one component has already been weighed. */
function sessionWithWeighed(): WeighingSession {
  const started = session();
  const selected = selectComponent(started, "DYE-1180");
  return {
    ...selected,
    components: selected.components.map((component) =>
      component.chemicalId === "DYE-1180"
        ? { ...component, state: "WEIGHED" as const }
        : component,
    ),
  };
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

describe("the weighing session aggregate", () => {
  describe("starting a session", () => {
    it("builds the components from the recipe, in recipe order", () => {
      const opened = session();

      expect(
        opened.components.map((component) => component.chemicalId),
      ).toEqual(["DYE-1180", "DYE-1181", "AUX-0101"]);
    });

    it("gives every component the target and tolerance of the recipe", () => {
      const opened = session();

      expect(opened.components[0]).toEqual({
        chemicalId: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        sequence: 1,
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        proposedLot: "2026-0387",
        state: "PENDING",
        // Every component starts with its preconditions unmet: nothing has been scanned,
        // confirmed or weighed yet.
        preconditions: {
          identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          lot: { state: "UNCONFIRMED", lot: null },
          container: {
            state: "UNCONFIRMED",
            containerId: null,
            tag: null,
            type: null,
            tareMg: null,
          },
        },
        // And with no weighing record: nothing has been weighed yet.
        recordId: null,
        // And with no override: nothing has been authorised yet.
        override: null,
      });
    });

    it("starts every component as PENDING, with nothing active", () => {
      const opened = session();

      expect(opened.components.every((c) => c.state === "PENDING")).toBe(true);
      expect(opened.activeChemicalId).toBeNull();
      expect(opened.measurement).toBeNull();
    });

    it("binds the session to the operator and the batch", () => {
      const opened = session();

      expect(opened.operatorId).toBe("op-1");
      expect(opened.operatorName).toBe("R. Karim");
      expect(opened.batchId).toBe("B-24187");
      expect(opened.sessionId).toBe("session-1");
      expect(opened.startedAt).toBe("2026-12-04T09:00:00.000Z");
      expect(opened.status).toBe("ACTIVE");
    });

    it("refuses a session with no operator to own it", async () => {
      const error = await expectAppError(() =>
        startSession({
          sessionId: "session-1",
          batchId: "B-24187",
          owner: { operatorId: "  ", operatorName: "Nobody" },
          startedAt: "2026-12-04T09:00:00.000Z",
          components: components(),
        }),
      );

      expect(error.code).toBe("SESSION_OWNER_MISSING");
      expect(error.status).toBe(401);
    });

    it("refuses a recipe with no components", async () => {
      const error = await expectAppError(() =>
        startSession({
          sessionId: "session-1",
          batchId: "B-24187",
          owner: OWNER,
          startedAt: "2026-12-04T09:00:00.000Z",
          components: [],
        }),
      );

      expect(error.code).toBe("SESSION_RECIPE_EMPTY");
      expect(error.status).toBe(502);
    });
  });

  describe("the suggested component", () => {
    it("is the first pending component in recipe order", () => {
      const opened = session();

      expect(suggestedComponent(opened)?.chemicalId).toBe("DYE-1180");
    });

    it("moves on to the next pending one when the first is active", () => {
      const opened = selectComponent(session(), "DYE-1180");

      expect(suggestedComponent(opened)?.chemicalId).toBe("DYE-1181");
    });

    it("is the next pending one when an earlier component was weighed", () => {
      const opened = sessionWithWeighed();

      expect(suggestedComponent(opened)?.chemicalId).toBe("DYE-1181");
    });

    it("is none when every component is finished", () => {
      const started = session();
      const finished: WeighingSession = {
        ...started,
        components: started.components.map((component) => ({
          ...component,
          state: "WEIGHED" as const,
        })),
      };

      expect(suggestedComponent(finished)).toBeNull();
    });

    it("is the first pending one in recipe order even when the array is out of order", () => {
      const started = session();
      const shuffled: WeighingSession = {
        ...started,
        components: [...started.components].reverse(),
      };

      expect(suggestedComponent(shuffled)?.chemicalId).toBe("DYE-1180");
    });
  });

  describe("selecting a component", () => {
    it("makes the chosen component the only ACTIVE one", () => {
      const opened = selectComponent(session(), "DYE-1181");

      const active = opened.components.filter((c) => c.state === "ACTIVE");
      expect(active).toHaveLength(1);
      expect(active[0]?.chemicalId).toBe("DYE-1181");
      expect(opened.activeChemicalId).toBe("DYE-1181");
    });

    it("puts the previous active component back to PENDING", () => {
      const first = selectComponent(session(), "DYE-1180");
      const second = selectComponent(first, "DYE-1181");

      const previous = second.components.find(
        (component) => component.chemicalId === "DYE-1180",
      );
      expect(previous?.state).toBe("PENDING");
    });

    it("changes nothing when the component is already active", () => {
      const opened = selectComponent(session(), "DYE-1180");

      expect(selectComponent(opened, "DYE-1180")).toBe(opened);
    });

    it("refuses a component that is not in the recipe", async () => {
      const error = await expectAppError(() =>
        selectComponent(session(), "DYE-9999"),
      );

      expect(error.code).toBe("COMPONENT_NOT_FOUND");
      expect(error.status).toBe(404);
    });

    it("refuses a WEIGHED component, naming the state that forbids it", async () => {
      const error = await expectAppError(() =>
        selectComponent(sessionWithWeighed(), "DYE-1180"),
      );

      expect(error.code).toBe("COMPONENT_NOT_SELECTABLE");
      expect(error.status).toBe(409);
      expect(error.details["state"]).toBe("WEIGHED");
    });

    it("refuses an OVERRIDDEN component as well", async () => {
      const started = session();
      const overridden: WeighingSession = {
        ...started,
        components: started.components.map((component) => ({
          ...component,
          state: "OVERRIDDEN" as const,
        })),
      };

      const error = await expectAppError(() =>
        selectComponent(overridden, "DYE-1180"),
      );

      expect(error.code).toBe("COMPONENT_NOT_SELECTABLE");
      expect(error.details["state"]).toBe("OVERRIDDEN");
    });

    it("leaves the session exactly as it was when a WEIGHED component is selected", async () => {
      const opened = sessionWithWeighed();

      await expectAppError(() => selectComponent(opened, "DYE-1180"));

      // The refused selection changed nothing: the states, the active component and the
      // measurement are all as they were.
      expect(opened.components).toEqual(sessionWithWeighed().components);
      expect(opened.activeChemicalId).toBe("DYE-1180");
    });
  });

  describe("the live measurement", () => {
    it("belongs to the active component", () => {
      const opened = selectComponent(session(), "DYE-1180");
      const measured = recordMeasurement(
        opened,
        "DYE-1180",
        true,
        "2026-12-04T09:01:00.000Z",
      );

      expect(measured.measurement).toEqual({
        chemicalId: "DYE-1180",
        isRunning: true,
        updatedAt: "2026-12-04T09:01:00.000Z",
      });
    });

    it("is reset when the operator switches components", () => {
      const opened = selectComponent(session(), "DYE-1180");
      const measured = recordMeasurement(
        opened,
        "DYE-1180",
        true,
        "2026-12-04T09:01:00.000Z",
      );

      const switched = selectComponent(measured, "DYE-1181");

      expect(switched.measurement).toBeNull();
    });

    it("is reset even when nothing was being read", () => {
      const opened = selectComponent(session(), "DYE-1180");
      const measured = recordMeasurement(
        opened,
        "DYE-1180",
        false,
        "2026-12-04T09:01:00.000Z",
      );

      expect(selectComponent(measured, "DYE-1181").measurement).toBeNull();
    });

    it("refuses a measurement for a component that is not the active one", async () => {
      const opened = selectComponent(session(), "DYE-1180");

      const error = await expectAppError(() =>
        recordMeasurement(opened, "DYE-1181", true, "2026-12-04T09:01:00.000Z"),
      );

      expect(error.code).toBe("COMPONENT_NOT_FOUND");
    });
  });

  describe("the active component", () => {
    it("is the component the session is working on", () => {
      const opened = selectComponent(session(), "DYE-1181");

      expect(activeComponent(opened)?.chemicalId).toBe("DYE-1181");
    });

    it("is none when nothing has been selected", () => {
      expect(activeComponent(session())).toBeNull();
    });

    it("is none when the active component is not in the list", () => {
      const started = session();

      expect(
        activeComponent({ ...started, activeChemicalId: "DYE-9999" }),
      ).toBeNull();
    });
  });

  describe("the states the station knows", () => {
    it("knows the four component states", () => {
      expect(
        ["PENDING", "ACTIVE", "WEIGHED", "OVERRIDDEN"].every(isComponentState),
      ).toBe(true);
    });

    it("refuses a state it does not know", () => {
      expect(isComponentState("QUIT")).toBe(false);
      expect(isComponentState(undefined)).toBe(false);
    });

    it("knows the two session statuses", () => {
      expect(["ACTIVE", "COMPLETED"].every(isSessionStatus)).toBe(true);
      expect(isSessionStatus("ABANDONED")).toBe(false);
    });
  });

  describe("the typed refusals", () => {
    it("names the owner of another operator's session", () => {
      const error = sessionOwnedByAnotherOperator(
        "B-24187",
        "op-2",
        "S. Rahman",
      );

      expect(error.code).toBe("SESSION_OWNED_BY_ANOTHER_OPERATOR");
      expect(error.status).toBe(409);
      expect(error.details["operatorId"]).toBe("op-2");
      expect(error.details["operatorName"]).toBe("S. Rahman");
    });

    it("refuses an unknown session", () => {
      const error = sessionNotFound("session-9");

      expect(error.code).toBe("SESSION_NOT_FOUND");
      expect(error.status).toBe(404);
    });

    it("refuses an unknown component", () => {
      const error = componentNotFound("session-1", "DYE-9999");

      expect(error.code).toBe("COMPONENT_NOT_FOUND");
      expect(error.status).toBe(404);
    });

    it("refuses a component that may not be selected", () => {
      const error = componentNotSelectable("session-1", "DYE-1180", "WEIGHED");

      expect(error.code).toBe("COMPONENT_NOT_SELECTABLE");
      expect(error.status).toBe(409);
    });
  });
});
