import { WeightClassification, createScaleProfile } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { ConfirmationGate } from "../scales/confirmation-gate";

import {
  evaluateConfirmationVerdict,
  judgeReading,
  type GateSessionFacts,
} from "./weighing-session-gate";
import type { SessionComponent } from "./weighing-session";

/** The Precision Scale of the training configuration. */
const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

/** The Heavy-Duty Scale of the training configuration. */
const HEAVY_DUTY = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1000,
  displayDecimals: 3,
});

/** A component with everything already established, unless a test says otherwise. */
function component(
  overrides: Partial<SessionComponent> = {},
): SessionComponent {
  return {
    chemicalId: "DYE-4471",
    name: "Remazol Yellow RGB",
    kind: "DYE",
    sequence: 3,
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
    // And with no override: nothing has been authorised yet.
    override: null,
    ...overrides,
  };
}

/** A scale gate that blocks nothing. */
function openScaleGate(): ConfirmationGate {
  return {
    scaleId: "precision",
    canConfirm: true,
    reasons: [],
    message: "",
    scaleName: "Precision Scale",
  };
}

function facts(overrides: Partial<GateSessionFacts> = {}): GateSessionFacts {
  return {
    component: component(),
    scale: PRECISION,
    requestedScaleId: null,
    netMg: 94_000,
    scaleGate: openScaleGate(),
    ...overrides,
  };
}

describe("the confirmation gate", () => {
  it("accepts a confirmation when everything holds", () => {
    const verdict = evaluateConfirmationVerdict(facts());

    expect(verdict.canConfirm).toBe(true);
    expect(verdict.reasons).toEqual([]);
    expect(verdict.message).toBe("");
  });

  it("names the scale it judged", () => {
    const verdict = evaluateConfirmationVerdict(facts());

    expect(verdict.scaleId).toBe("precision");
    expect(verdict.scaleName).toBe("Precision Scale");
  });

  it("refuses a reading that is over the tolerance", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 94_600 }));

    expect(verdict.canConfirm).toBe(false);
    expect(verdict.reasons).toContain("WEIGHT_OUT_OF_TOLERANCE");
    expect(verdict.classification).toBe(WeightClassification.OVER);
  });

  it("refuses a reading that is under the tolerance", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 93_400 }));

    expect(verdict.reasons).toContain("WEIGHT_OUT_OF_TOLERANCE");
    expect(verdict.classification).toBe(WeightClassification.UNDER);
  });

  it("accepts the reading on the lower tolerance boundary", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 93_500 }));

    expect(verdict.canConfirm).toBe(true);
    expect(verdict.classification).toBe(WeightClassification.ACCEPTABLE);
  });

  it("accepts the reading on the upper tolerance boundary", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 94_500 }));

    expect(verdict.canConfirm).toBe(true);
  });

  it("judges the submitted reading and not the one the scale is showing", () => {
    // The scale holds an acceptable reading, but the operator submitted 94.6 g.
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 94_600 }));

    expect(verdict.netMg).toBe(94_600);
    expect(verdict.reasons).toContain("WEIGHT_OUT_OF_TOLERANCE");
  });

  it("refuses an unverified identity", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          },
        }),
      }),
    );

    expect(verdict.reasons).toContain("IDENTITY_UNVERIFIED");
    expect(verdict.message).toContain("dyestuff");
  });

  it("refuses an unconfirmed lot", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            lot: { state: "UNCONFIRMED", lot: null },
          },
        }),
      }),
    );

    expect(verdict.reasons).toContain("LOT_UNCONFIRMED");
  });

  it("refuses an unconfirmed container", () => {
    const verdict = evaluateConfirmationVerdict(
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

    expect(verdict.reasons).toContain("CONTAINER_UNCONFIRMED");
  });

  it("refuses a session with no active component", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({ component: null, netMg: null, scale: null }),
    );

    expect(verdict.canConfirm).toBe(false);
    expect(verdict.reasons).toContain("NO_ACTIVE_COMPONENT");
  });

  it("names every missing condition at once", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({
        component: component({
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
        }),
        netMg: 94_600,
      }),
    );

    expect(verdict.reasons).toEqual([
      "IDENTITY_UNVERIFIED",
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
      "WEIGHT_OUT_OF_TOLERANCE",
    ]);
  });

  it("reports the reasons in the order the operator can act in", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({
        component: component({
          preconditions: {
            ...component().preconditions,
            identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          },
        }),
        netMg: 94_600,
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["READING_NOT_STABLE", "SCALE_OUT_OF_CALIBRATION"],
          message: "",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.reasons).toEqual([
      "IDENTITY_UNVERIFIED",
      "WEIGHT_OUT_OF_TOLERANCE",
      "READING_NOT_STABLE",
      "SCALE_OUT_OF_CALIBRATION",
    ]);
  });

  it("refuses a scale the rule did not select", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({ requestedScaleId: "heavy-duty" }),
    );

    expect(verdict.canConfirm).toBe(false);
    expect(verdict.reasons).toContain("WRONG_SCALE");
  });

  it("accepts the scale the rule did select", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({ requestedScaleId: "precision" }),
    );

    expect(verdict.canConfirm).toBe(true);
  });

  it("carries the scale-side reasons over", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: [
            "READING_NOT_STABLE",
            "SCALE_UNAVAILABLE",
            "SCALE_OUT_OF_CALIBRATION",
          ],
          message: "",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.reasons).toEqual([
      "READING_NOT_STABLE",
      "SCALE_UNAVAILABLE",
      "SCALE_OUT_OF_CALIBRATION",
    ]);
  });

  it("does not use the scale gate's own reading verdict", () => {
    // The scale gate's READING_NOT_ACCEPTABLE is about the reading the scale holds. This gate
    // judges the submitted reading itself and names the reason WEIGHT_OUT_OF_TOLERANCE.
    const verdict = evaluateConfirmationVerdict(
      facts({
        scaleGate: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["READING_NOT_ACCEPTABLE"],
          message: "",
          scaleName: "Precision Scale",
        },
      }),
    );

    expect(verdict.reasons).not.toContain("READING_NOT_ACCEPTABLE");
    expect(verdict.reasons).not.toContain("WEIGHT_OUT_OF_TOLERANCE");
    expect(verdict.canConfirm).toBe(true);
  });

  it("has no reason when the scale gate was never asked", () => {
    const verdict = evaluateConfirmationVerdict(facts({ scaleGate: null }));

    expect(verdict.canConfirm).toBe(true);
  });

  it("judges a reading on the Heavy-Duty Scale against the same band", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({ scale: HEAVY_DUTY, netMg: 94_600 }),
    );

    expect(verdict.reasons).toContain("WEIGHT_OUT_OF_TOLERANCE");
  });

  it("does not judge a reading when there is no scale to judge it on", () => {
    const verdict = evaluateConfirmationVerdict(
      facts({ scale: null, netMg: 94_600 }),
    );

    expect(verdict.classification).toBeNull();
    expect(verdict.reasons).not.toContain("WEIGHT_OUT_OF_TOLERANCE");
  });
});

describe("the surplus of the judged reading", () => {
  it("is reported for a reading that is over the band", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 96_400 }));

    expect(verdict.surplus?.amountMg).toBe(2_400);
    expect(verdict.surplus?.percentOfTarget).toBe(2.55);
  });

  it("is absent for a reading that is inside the band", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 94_000 }));

    expect(verdict.surplus).toBeNull();
  });

  it("is absent when there was no reading", () => {
    const verdict = evaluateConfirmationVerdict(facts({ netMg: null }));

    expect(verdict.surplus).toBeNull();
  });

  it("is the kernel's own surplus and not a number of the gate's own", () => {
    // The gate and the surplus report must agree about the same reading, so the gate's surplus is
    // the shared judgement's surplus.
    const verdict = evaluateConfirmationVerdict(facts({ netMg: 96_400 }));
    const judgement = judgeReading(component(), PRECISION, 96_400, 0);

    expect(verdict.surplus?.amountMg).toBe(judgement?.surplus?.amountMg);
    expect(verdict.surplus?.percentOfTarget).toBe(
      judgement?.surplus?.percentOfTarget,
    );
  });
});
