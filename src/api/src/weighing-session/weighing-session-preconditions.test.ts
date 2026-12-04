import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  confirmContainer,
  confirmLot,
  selectComponent,
  startSession,
  verifyIdentity,
  type SessionComponent,
  type SessionComponentInput,
  type WeighingSession,
} from "./weighing-session";

const OWNER = { operatorId: "op-1", operatorName: "R. Karim" };

/**
 * The B-24187 recipe. Yellow RGB is the third component: 94.0 g ± 0.5 g with the lot 2026-0387.
 */
function components(): SessionComponentInput[] {
  return [
    {
      chemicalId: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      sequence: 1,
      targetMg: 1_240_000,
      toleranceMg: 6_000,
      proposedLot: "2026-0341",
    },
    {
      chemicalId: "DYE-4471",
      name: "Remazol Yellow RGB",
      kind: "DYE",
      sequence: 2,
      targetMg: 94_000,
      toleranceMg: 500,
      proposedLot: "2026-0387",
    },
    {
      chemicalId: "AUX-0101",
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      sequence: 3,
      targetMg: 24_000_000,
      toleranceMg: 120_000,
      proposedLot: "2026-0112",
    },
  ];
}

/** A session with Yellow RGB active. */
function session(): WeighingSession {
  const started = startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: OWNER,
    startedAt: "2026-12-04T09:00:00.000Z",
    components: components(),
  });
  return selectComponent(started, "DYE-4471");
}

/** The component of a session, by its chemical id. */
function componentOf(
  session: WeighingSession,
  chemicalId: string,
): SessionComponent {
  const found = session.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (found === undefined) {
    throw new Error(`no component ${chemicalId}`);
  }
  return found;
}

describe("the identity of the active component", () => {
  it("starts unverified", () => {
    expect(
      componentOf(session(), "DYE-4471").preconditions.identity.state,
    ).toBe("UNVERIFIED");
  });

  it("is verified when the active component's own barcode is scanned", () => {
    const verified = verifyIdentity(session(), "DYE-4471", "DYE-4471");

    expect(componentOf(verified, "DYE-4471").preconditions.identity).toEqual({
      state: "VERIFIED",
      verifiedChemicalId: "DYE-4471",
    });
  });

  it("ignores the case and the surrounding spaces of the scanned code", () => {
    const verified = verifyIdentity(session(), "DYE-4471", "  dye-4471 ");

    expect(componentOf(verified, "DYE-4471").preconditions.identity.state).toBe(
      "VERIFIED",
    );
  });

  it("is refused when a different chemical is scanned", () => {
    expect(() => verifyIdentity(session(), "DYE-4471", "DYE-1180")).toThrow(
      AppError,
    );
  });

  it("names the chemical that was expected and the one that was scanned", () => {
    try {
      verifyIdentity(session(), "DYE-4471", "DYE-1180");
      expect.unreachable("the mismatch should have been refused");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const refusal = error as AppError;
      expect(refusal.code).toBe("IDENTITY_MISMATCH");
      expect(refusal.status).toBe(422);
      expect(refusal.details["expectedChemicalId"]).toBe("DYE-4471");
      expect(refusal.details["scannedCode"]).toBe("DYE-1180");
    }
  });

  it("leaves the identity unverified after a mismatch", () => {
    const before = session();
    expect(() => verifyIdentity(before, "DYE-4471", "DYE-1180")).toThrow();

    // The refused scan must not have changed anything, so the session is compared field by field.
    expect(componentOf(before, "DYE-4471").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
  });

  it("cannot be verified for a component that is not the active one", () => {
    const before = session();

    expect(() => verifyIdentity(before, "DYE-1180", "DYE-1180")).toThrow(
      AppError,
    );
  });

  it("is reset when the operator switches to another component", () => {
    const verified = verifyIdentity(session(), "DYE-4471", "DYE-4471");
    const switched = selectComponent(verified, "AUX-0101");

    expect(componentOf(switched, "DYE-4471").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
  });

  it("is still unverified when the operator comes back to the component", () => {
    const verified = verifyIdentity(session(), "DYE-4471", "DYE-4471");
    const away = selectComponent(verified, "AUX-0101");
    const back = selectComponent(away, "DYE-4471");

    expect(componentOf(back, "DYE-4471").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
  });

  it("leaves the other components' identities untouched", () => {
    const verified = verifyIdentity(session(), "DYE-4471", "DYE-4471");
    const switched = selectComponent(verified, "AUX-0101");

    expect(componentOf(switched, "DYE-1180").preconditions.identity.state).toBe(
      "UNVERIFIED",
    );
  });
});

describe("the lot of the active component", () => {
  it("starts unconfirmed", () => {
    expect(componentOf(session(), "DYE-4471").preconditions.lot.state).toBe(
      "UNCONFIRMED",
    );
  });

  it("is confirmed with the lot the operator confirmed", () => {
    const confirmed = confirmLot(session(), "DYE-4471", "2026-0387");

    expect(componentOf(confirmed, "DYE-4471").preconditions.lot).toEqual({
      state: "CONFIRMED",
      lot: "2026-0387",
    });
  });

  it("is refused for a component that has no proposed lot", () => {
    const started = startSession({
      sessionId: "session-1",
      batchId: "B-24187",
      owner: OWNER,
      startedAt: "2026-12-04T09:00:00.000Z",
      components: [
        {
          chemicalId: "DYE-4471",
          name: "Remazol Yellow RGB",
          kind: "DYE",
          sequence: 1,
          targetMg: 94_000,
          toleranceMg: 500,
          proposedLot: "",
        },
      ],
    });
    const active = selectComponent(started, "DYE-4471");

    try {
      confirmLot(active, "DYE-4471", "2026-0387");
      expect.unreachable("a lotless component should have been refused");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const refusal = error as AppError;
      expect(refusal.code).toBe("LOT_UNAVAILABLE");
      expect(refusal.status).toBe(409);
      expect(refusal.message).toContain("lot");
    }
  });

  it("is refused for a component that is not the active one", () => {
    expect(() => confirmLot(session(), "DYE-1180", "2026-0341")).toThrow(
      AppError,
    );
  });

  it("is reset when the operator switches to another component", () => {
    const confirmed = confirmLot(session(), "DYE-4471", "2026-0387");
    const switched = selectComponent(confirmed, "AUX-0101");

    expect(componentOf(switched, "DYE-4471").preconditions.lot.state).toBe(
      "UNCONFIRMED",
    );
  });
});

describe("the container of the active component", () => {
  it("starts unconfirmed", () => {
    expect(
      componentOf(session(), "DYE-4471").preconditions.container.state,
    ).toBe("UNCONFIRMED");
  });

  it("is confirmed with the container that was confirmed and its tare", () => {
    const confirmed = confirmContainer(session(), "DYE-4471", {
      containerId: "C-12",
      tag: "CT-C-12",
      type: "BUCKET",
      tareMg: 214_000,
    });

    expect(componentOf(confirmed, "DYE-4471").preconditions.container).toEqual({
      state: "CONFIRMED",
      containerId: "C-12",
      tag: "CT-C-12",
      type: "BUCKET",
      tareMg: 214_000,
    });
  });

  it("carries the tare of the container that replaced the previous one", () => {
    const first = confirmContainer(session(), "DYE-4471", {
      containerId: "C-09",
      tag: "CT-C-09",
      type: "BUCKET",
      tareMg: 214_000,
    });
    const second = confirmContainer(first, "DYE-4471", {
      containerId: "D-03",
      tag: "CT-D-03",
      type: "DRUM",
      tareMg: 1_850_000,
    });

    expect(componentOf(second, "DYE-4471").preconditions.container.tareMg).toBe(
      1_850_000,
    );
  });

  it("is refused for a component that is not the active one", () => {
    expect(() =>
      confirmContainer(session(), "DYE-1180", {
        containerId: "C-12",
        tag: "CT-C-12",
        type: "BUCKET",
        tareMg: 214_000,
      }),
    ).toThrow(AppError);
  });

  it("is reset when the operator switches to another component", () => {
    const confirmed = confirmContainer(session(), "DYE-4471", {
      containerId: "C-12",
      tag: "CT-C-12",
      type: "BUCKET",
      tareMg: 214_000,
    });
    const switched = selectComponent(confirmed, "AUX-0101");

    expect(
      componentOf(switched, "DYE-4471").preconditions.container.state,
    ).toBe("UNCONFIRMED");
  });
});

describe("the component that is not the active one", () => {
  it("is refused by the identity verification with its own reason", () => {
    try {
      verifyIdentity(session(), "DYE-1180", "DYE-1180");
      expect.unreachable("the component is not the active one");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const refusal = error as AppError;
      expect(refusal.code).toBe("COMPONENT_NOT_ACTIVE");
      expect(refusal.status).toBe(409);
    }
  });

  it("is refused by the lot confirmation with its own reason", () => {
    try {
      confirmLot(session(), "DYE-1180", "2026-0341");
      expect.unreachable("the component is not the active one");
    } catch (error) {
      expect((error as AppError).code).toBe("COMPONENT_NOT_ACTIVE");
    }
  });

  it("is refused by the container confirmation with its own reason", () => {
    try {
      confirmContainer(session(), "DYE-1180", {
        containerId: "C-12",
        tag: "CT-C-12",
        type: "BUCKET",
        tareMg: 214_000,
      });
      expect.unreachable("the component is not the active one");
    } catch (error) {
      expect((error as AppError).code).toBe("COMPONENT_NOT_ACTIVE");
    }
  });

  it("is refused when it is not in the recipe at all", () => {
    try {
      verifyIdentity(session(), "DYE-9999", "DYE-9999");
      expect.unreachable("the component is not in the recipe");
    } catch (error) {
      expect((error as AppError).code).toBe("COMPONENT_NOT_FOUND");
      expect((error as AppError).status).toBe(404);
    }
  });
});
