import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { evaluateConfirmationGate } from "./confirmation-gate";

describe("the confirmation gate", () => {
  it("lets a stable, available and calibrated scale through", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: false,
    });

    expect(gate.canConfirm).toBe(true);
    expect(gate.reasons).toEqual([]);
    expect(gate.message).toBe("");
  });

  it("lets a stable and acceptable reading through", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: false,
      classification: WeightClassification.ACCEPTABLE,
    });

    expect(gate.canConfirm).toBe(true);
  });

  it("blocks a reading that is still settling", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: false,
      isAvailable: true,
      isCalibrationDue: false,
    });

    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual(["READING_NOT_STABLE"]);
    expect(gate.message).toContain("settling");
  });

  it("blocks a scale that is not answering", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: false,
      isCalibrationDue: false,
    });

    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual(["SCALE_UNAVAILABLE"]);
    expect(gate.message).toContain("not available");
  });

  it("blocks a scale that is past its calibration date", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: true,
    });

    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
    expect(gate.message).toContain("calibration");
  });

  it("blocks a reading that is not acceptable", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: false,
      classification: WeightClassification.OVER,
    });

    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual(["READING_NOT_ACCEPTABLE"]);
  });

  it("does not judge the weight when the caller gave no classification", () => {
    // The weight is the weighing session's business. Without a verdict there is nothing to judge.
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: false,
    });

    expect(gate.canConfirm).toBe(true);
    expect(gate.reasons).toEqual([]);
  });

  it("reports every reason, not only the first", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: false,
      isAvailable: false,
      isCalibrationDue: true,
      classification: WeightClassification.UNDER,
    });

    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual([
      "READING_NOT_STABLE",
      "SCALE_UNAVAILABLE",
      "SCALE_OUT_OF_CALIBRATION",
      "READING_NOT_ACCEPTABLE",
    ]);
  });

  it("names the scale in the message when it has a name", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      scaleName: "Precision Scale",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: true,
    });

    expect(gate.message).toContain("Precision Scale");
  });

  it("names the scale by its id when it has no name", () => {
    const gate = evaluateConfirmationGate({
      scaleId: "precision",
      isStable: true,
      isAvailable: true,
      isCalibrationDue: true,
    });

    expect(gate.message).toContain("precision");
  });
});
