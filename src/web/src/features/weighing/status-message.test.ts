import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createTextReader } from "../../text/use-text";
import { statusModel, type StatusMessageInput } from "./status-message";

/**
 * The tests of the status line's wording.
 *
 * The model decides *what* the situation is; the text table decides *how it is said*. These tests
 * are about that second half, and they read the table rather than repeating literals, so a wording
 * change in the table is a change these tests will notice.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The input of a settled, acceptable reading on a working scale. */
const ACCEPTABLE: StatusMessageInput = {
  classification: WeightClassification.ACCEPTABLE,
  hints: { isTargetAchieved: false, isApproaching: false },
  isStable: true,
  hasComponent: true,
  hasJustWeighed: false,
  isScaleAvailable: true,
  remainingText: "0.0000 kg",
  surplusText: null,
};

describe("the status line's wording", () => {
  it("says the requirement is satisfied when the reading is acceptable", () => {
    const model = statusModel(ACCEPTABLE, TEXT);

    expect(model.situation).toBe("ACCEPTABLE");
    expect(model.text).toBe(TEXT.t("status.messages.ACCEPTABLE"));
  });

  it("names how much is still to weigh when the reading is under", () => {
    const model = statusModel(
      {
        ...ACCEPTABLE,
        classification: WeightClassification.UNDER,
        remainingText: "0.0440 kg",
      },
      TEXT,
    );

    expect(model.situation).toBe("UNDER");
    expect(model.text).toContain("0.0440 kg");
  });

  it("names the surplus when the reading is over", () => {
    const model = statusModel(
      {
        ...ACCEPTABLE,
        classification: WeightClassification.OVER,
        surplusText: "0.0064 kg",
      },
      TEXT,
    );

    expect(model.situation).toBe("OVER");
    expect(model.text).toContain("0.0064 kg");
  });

  it("never names a surplus when the reading is not over", () => {
    const model = statusModel(
      {
        ...ACCEPTABLE,
        classification: WeightClassification.UNDER,
        surplusText: "0.0064 kg",
      },
      TEXT,
    );

    expect(model.text).not.toContain("0.0064 kg");
  });

  it("says the scale is not answering before it says anything about the weight", () => {
    const model = statusModel({ ...ACCEPTABLE, isScaleAvailable: false }, TEXT);

    expect(model.situation).toBe("SCALE_UNAVAILABLE");
    expect(model.text).toBe(TEXT.t("status.situations.SCALE_UNAVAILABLE"));
  });

  it("says there is nothing to weigh when no component is chosen", () => {
    const model = statusModel({ ...ACCEPTABLE, hasComponent: false }, TEXT);

    expect(model.situation).toBe("NO_COMPONENT");
    expect(model.text).toBe(TEXT.t("status.situations.NO_COMPONENT"));
  });

  it("says the component is weighed when the confirmation has landed", () => {
    const model = statusModel(
      { ...ACCEPTABLE, hasComponent: false, hasJustWeighed: true },
      TEXT,
    );

    expect(model.situation).toBe("COMPONENT_WEIGHED");
    expect(model.text).toBe(TEXT.t("status.situations.COMPONENT_WEIGHED"));
  });

  it("says the weight is still settling before it gives a verdict", () => {
    const model = statusModel({ ...ACCEPTABLE, isStable: false }, TEXT);

    expect(model.situation).toBe("SETTLING");
    expect(model.text).toBe(TEXT.t("status.situations.SETTLING"));
  });

  it("calls an excess and an unreachable scale an alert, and nothing else", () => {
    expect(
      statusModel(
        { ...ACCEPTABLE, classification: WeightClassification.OVER },
        TEXT,
      ).isAlert,
    ).toBe(true);
    expect(
      statusModel({ ...ACCEPTABLE, isScaleAvailable: false }, TEXT).isAlert,
    ).toBe(true);
    expect(statusModel(ACCEPTABLE, TEXT).isAlert).toBe(false);
  });

  it("carries the verdict through to the model, so the line may colour by it", () => {
    const model = statusModel(
      { ...ACCEPTABLE, classification: WeightClassification.OVER },
      TEXT,
    );

    expect(model.classification).toBe(WeightClassification.OVER);
  });

  it("leaves the verdict empty when the station gave none", () => {
    const model = statusModel(
      { ...ACCEPTABLE, classification: null, isStable: false },
      TEXT,
    );

    expect(model.classification).toBeNull();
  });
});
