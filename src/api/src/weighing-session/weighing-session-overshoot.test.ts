import { WeightClassification, createScaleProfile } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { judgeReading } from "./weighing-session-gate";
import {
  evaluateOvershoot,
  evaluateSurplusReport,
  type OvershootFacts,
} from "./weighing-session-overshoot";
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

/** Yellow RGB: 94.0 g ± 0.5 g, lot 2026-0387. */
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
    // The component is still ACTIVE, so it has no weighing record behind it and no supervisor
    // authorisation (bolt 026 added both fields to the component document).
    recordId: null,
    override: null,
    ...overrides,
  };
}

/** The facts of a live reading, judged by the shared judgement. */
function facts(
  overrides: Partial<OvershootFacts> & { netMg?: number | null } = {},
): OvershootFacts {
  const netMg = "netMg" in overrides ? overrides.netMg : 96_400;
  const active = "component" in overrides ? overrides.component : component();
  const scale = "scale" in overrides ? overrides.scale : PRECISION;
  const result =
    "result" in overrides
      ? overrides.result
      : judgeReading(active, scale, netMg, 10);
  return {
    component: active,
    scale,
    netMg,
    result,
  };
}

describe("the overshoot of a live reading", () => {
  it("reports the surplus of 96.4 g for a 94.0 g target", () => {
    const state = evaluateOvershoot(facts({ netMg: 96_400 }));

    expect(state.surplus?.amountMg).toBe(2_400);
    expect(state.surplus?.percentOfTarget).toBe(2.55);
  });

  it("is overshooting when the reading is over the band", () => {
    const state = evaluateOvershoot(facts({ netMg: 96_400 }));

    expect(state.isOvershooting).toBe(true);
    expect(state.classification).toBe(WeightClassification.OVER);
  });

  it("says so in words the operator can act on", () => {
    const state = evaluateOvershoot(facts({ netMg: 96_400 }));

    expect(state.message).toContain("2.4 g");
    expect(state.message).toContain("+2.55%");
    expect(state.message).toContain("Remove material");
  });

  it("names the reading it was computed from", () => {
    const state = evaluateOvershoot(facts({ netMg: 96_400 }));

    expect(state.netMg).toBe(96_400);
    expect(state.targetMg).toBe(94_000);
  });

  it("has no surplus for a reading inside the band", () => {
    const state = evaluateOvershoot(facts({ netMg: 94_000 }));

    expect(state.isOvershooting).toBe(false);
    expect(state.classification).toBe(WeightClassification.ACCEPTABLE);
    expect(state.surplus).toBeNull();
    expect(state.message).toBe("");
  });

  it("has no surplus for a reading below the band", () => {
    const state = evaluateOvershoot(facts({ netMg: 93_400 }));

    expect(state.classification).toBe(WeightClassification.UNDER);
    expect(state.surplus).toBeNull();
  });

  it("has no surplus at the upper edge of the band", () => {
    const state = evaluateOvershoot(facts({ netMg: 94_500 }));

    expect(state.classification).toBe(WeightClassification.ACCEPTABLE);
    expect(state.surplus).toBeNull();
  });

  it("has a surplus just past the upper edge of the band", () => {
    const state = evaluateOvershoot(facts({ netMg: 94_600 }));

    expect(state.isOvershooting).toBe(true);
    expect(state.surplus?.amountMg).toBe(600);
  });

  it("returns to ACCEPTABLE when the weight comes back into range", () => {
    // The reading goes over the band, and then the operator removes material. The report is
    // derived, so the next reading inside the band is simply acceptable again.
    const overshooting = evaluateOvershoot(facts({ netMg: 96_400 }));
    expect(overshooting.isOvershooting).toBe(true);

    const back = evaluateOvershoot(facts({ netMg: 94_100 }));

    expect(back.isOvershooting).toBe(false);
    expect(back.classification).toBe(WeightClassification.ACCEPTABLE);
    expect(back.surplus).toBeNull();
    expect(back.message).toBe("");
  });

  it("has nothing to say when there was no reading", () => {
    const state = evaluateOvershoot(facts({ netMg: null }));

    expect(state.classification).toBeNull();
    expect(state.surplus).toBeNull();
    expect(state.isOvershooting).toBe(false);
    expect(state.netMg).toBeNull();
  });

  it("has nothing to say when there is no active component", () => {
    const state = evaluateOvershoot(
      facts({ component: null, netMg: 96_400, result: null }),
    );

    expect(state.classification).toBeNull();
    expect(state.surplus).toBeNull();
    expect(state.targetMg).toBeNull();
  });
});

describe("the surplus report", () => {
  it("states the inclusive band of the active component", () => {
    const report = evaluateSurplusReport(facts());

    expect(report.targetMg).toBe(94_000);
    expect(report.toleranceMg).toBe(500);
    expect(report.minMg).toBe(93_500);
    expect(report.maxMg).toBe(94_500);
  });

  it("names the scale the rule selects", () => {
    const report = evaluateSurplusReport(facts());

    expect(report.scaleId).toBe("precision");
    expect(report.scaleName).toBe("Precision Scale");
  });

  it("carries the state of the reading", () => {
    const report = evaluateSurplusReport(facts({ netMg: 96_400 }));

    expect(report.state.isOvershooting).toBe(true);
    expect(report.state.surplus?.amountMg).toBe(2_400);
  });

  it("states no band when there is no active component", () => {
    const report = evaluateSurplusReport(
      facts({ component: null, netMg: null, result: null }),
    );

    expect(report.targetMg).toBeNull();
    expect(report.toleranceMg).toBeNull();
    expect(report.minMg).toBeNull();
    expect(report.maxMg).toBeNull();
  });

  it("states the band of the active component and of no other", () => {
    // The report is about the active component. Another component's target is not in it, because
    // an overshoot changes no other component's target.
    const report = evaluateSurplusReport(facts({ netMg: 96_400 }));

    expect(report.targetMg).toBe(94_000);
    expect(JSON.stringify(report)).not.toContain("AUX-0101");
  });

  it("states the band of a component on the Heavy-Duty Scale", () => {
    const report = evaluateSurplusReport(
      facts({
        scale: HEAVY_DUTY,
        netMg: 96_400,
      }),
    );

    expect(report.scaleId).toBe("heavy-duty");
    expect(report.minMg).toBe(93_500);
    expect(report.maxMg).toBe(94_500);
  });
});

describe("the shared reading judgement", () => {
  it("judges the reading the same way for the gate and for the report", () => {
    // The gate and the surplus report must never disagree about a reading: the browser must never
    // be shown a surplus for a reading the gate considers acceptable.
    const judgement = judgeReading(component(), PRECISION, 96_400, 10);
    const state = evaluateOvershoot(facts({ netMg: 96_400 }));

    expect(judgement?.classification).toBe(WeightClassification.OVER);
    expect(state.classification).toBe(judgement?.classification);
    expect(state.surplus?.amountMg).toBe(judgement?.surplus?.amountMg);
    expect(state.surplus?.percentOfTarget).toBe(
      judgement?.surplus?.percentOfTarget,
    );
  });

  it("judges nothing when there is no scale to judge the reading on", () => {
    const judgement = judgeReading(component(), null, 96_400, 10);

    expect(judgement).toBeNull();
  });

  it("judges nothing when there is no component to judge the reading against", () => {
    const judgement = judgeReading(null, PRECISION, 96_400, 10);

    expect(judgement).toBeNull();
  });

  it("judges nothing when there is no reading", () => {
    const judgement = judgeReading(component(), PRECISION, null, 10);

    expect(judgement).toBeNull();
  });
});
