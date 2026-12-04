import { createScaleProfile } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { SessionComponent } from "./weighing-session";
import {
  evaluateOverrideVerdict,
  type GateSessionFacts,
} from "./weighing-session-gate";

const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

/** Yellow RGB: 94.0 g ± 0.5 g, so the band is 93 500 mg to 94 500 mg. */
function component(
  overrides: Partial<SessionComponent> = {},
): SessionComponent {
  return {
    chemicalId: "DYE-4471",
    name: "Remazol Yellow RGB",
    kind: "DYE",
    sequence: 1,
    targetMg: 94_000,
    toleranceMg: 500,
    proposedLot: "2026-0387",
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
    // A component that has not been weighed has no record yet.
    recordId: null,
    override: null,
    ...overrides,
  };
}

function facts(overrides: Partial<GateSessionFacts> = {}): GateSessionFacts {
  return {
    component: component(),
    scale: PRECISION,
    requestedScaleId: null,
    netMg: 92_000,
    scaleGate: null,
    ...overrides,
  };
}

describe("evaluateOverrideVerdict", () => {
  it("accepts an out-of-tolerance reading", () => {
    const verdict = evaluateOverrideVerdict(facts());

    expect(verdict.canOverride).toBe(true);
    expect(verdict.reasons).toEqual([]);
  });

  it("accepts a reading under the band", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 90_000 }));

    expect(verdict.canOverride).toBe(true);
    expect(verdict.classification).toBe("UNDER");
  });

  it("accepts a reading over the band", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 96_000 }));

    expect(verdict.canOverride).toBe(true);
    expect(verdict.classification).toBe("OVER");
  });

  it("refuses a reading within the tolerance", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 94_000 }));

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("OVERRIDE_NOT_ALLOWED");
  });

  it("refuses a reading on the lower band edge", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 93_500 }));

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("OVERRIDE_NOT_ALLOWED");
  });

  it("refuses a reading on the upper band edge", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 94_500 }));

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("OVERRIDE_NOT_ALLOWED");
  });

  it("keeps the unverified identity as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          },
        }),
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("IDENTITY_UNVERIFIED");
  });

  it("keeps the unconfirmed lot as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            lot: { state: "UNCONFIRMED", lot: null },
          },
        }),
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("LOT_UNCONFIRMED");
  });

  it("keeps the unconfirmed container as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            container: {
              state: "UNCONFIRMED",
              containerId: null,
              tag: null,
              type: null,
              tareMg: null,
            },
          },
        }),
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("CONTAINER_UNCONFIRMED");
  });

  it("keeps the missing active component as a reason", () => {
    const verdict = evaluateOverrideVerdict(facts({ component: null }));

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("NO_ACTIVE_COMPONENT");
  });

  it("keeps an unstable reading as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["READING_NOT_STABLE"],
          message: "The weight is still settling.",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("READING_NOT_STABLE");
  });

  it("keeps an unavailable scale as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["SCALE_UNAVAILABLE"],
          message: "The scale is not available.",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("SCALE_UNAVAILABLE");
  });

  it("keeps an uncalibrated scale as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["SCALE_OUT_OF_CALIBRATION"],
          message: "The scale is past its calibration date.",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("SCALE_OUT_OF_CALIBRATION");
  });

  it("keeps a wrong scale as a reason", () => {
    const verdict = evaluateOverrideVerdict(
      facts({ requestedScaleId: "heavy-duty" }),
    );

    expect(verdict.canOverride).toBe(false);
    expect(verdict.reasons).toContain("WRONG_SCALE");
  });

  it("names every missing condition at once", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        component: null,
        netMg: 92_000,
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["READING_NOT_STABLE", "SCALE_UNAVAILABLE"],
          message: "The scale is not answering.",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.reasons).toEqual([
      "NO_ACTIVE_COMPONENT",
      "READING_NOT_STABLE",
      "SCALE_UNAVAILABLE",
    ]);
  });

  it("reports the classification of the submitted reading", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: 92_000 }));

    expect(verdict.classification).toBe("UNDER");
    expect(verdict.netMg).toBe(92_000);
  });

  it("reports no classification when there is no reading", () => {
    const verdict = evaluateOverrideVerdict(facts({ netMg: null }));

    expect(verdict.classification).toBeNull();
  });

  it("says nothing when the override may go ahead", () => {
    const verdict = evaluateOverrideVerdict(facts());

    expect(verdict.message).toBe("");
  });

  it("says what is missing when it may not", () => {
    const verdict = evaluateOverrideVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          },
        }),
      }),
    );

    expect(verdict.message).not.toBe("");
  });

  it("writes nothing: it is a pure function", () => {
    const verdict = evaluateOverrideVerdict(facts());

    expect(verdict).toEqual({
      canOverride: true,
      reasons: [],
      message: "",
      scaleId: "precision",
      scaleName: "Precision Scale",
      classification: "UNDER",
      netMg: 92_000,
    });
  });
});
