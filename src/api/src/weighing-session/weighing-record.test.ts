import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  createWeighingRecord,
  isWeighingResult,
  toleranceBand,
  weighingRecordInvalid,
  type WeighingRecordDraft,
} from "./weighing-record";

/** The facts of a weighing of Yellow RGB, before they become a record. */
function draft(
  overrides: Partial<WeighingRecordDraft> = {},
): WeighingRecordDraft {
  return {
    sessionId: "session-1",
    batchId: "B-24187",
    recipeId: "B-24187",
    recipeName: "Teal 4C",
    chemicalId: "DYE-4471",
    chemicalName: "Remazol Yellow RGB",
    targetMg: 94_000,
    actualMg: 94_000,
    toleranceMinMg: 93_500,
    toleranceMaxMg: 94_500,
    scaleId: "precision",
    scaleName: "Precision Scale",
    result: WeightClassification.ACCEPTABLE,
    lot: "2026-0387",
    containerId: "C-12",
    containerTag: "CT-C-12",
    tareMg: 214_000,
    operatorId: "op-1",
    operatorName: "R. Karim",
    confirmedAt: "2026-12-04T09:12:33.000Z",
    ...overrides,
  };
}

describe("the weighing record", () => {
  it("carries every field of the weighing", () => {
    const record = createWeighingRecord("rec-1", draft());

    expect(record).toEqual({
      recordId: "rec-1",
      ...draft(),
      correctsRecordId: null,
    });
  });

  it("names the record it corrects when it corrects one", () => {
    const record = createWeighingRecord("rec-2", draft(), "rec-1");

    expect(record.correctsRecordId).toBe("rec-1");
  });

  it("corrects nothing by default", () => {
    expect(createWeighingRecord("rec-1", draft()).correctsRecordId).toBeNull();
  });

  it("knows the three results a weighing can carry", () => {
    expect(
      [
        WeightClassification.ACCEPTABLE,
        WeightClassification.UNDER,
        WeightClassification.OVER,
      ].every(isWeighingResult),
    ).toBe(true);
  });

  it("refuses a result it does not know", () => {
    expect(isWeighingResult("RECORDED")).toBe(false);
    expect(isWeighingResult(undefined)).toBe(false);
  });
});

describe("the tolerance band", () => {
  it("is the target and the tolerance as two absolute edges", () => {
    expect(toleranceBand(94_000, 500)).toEqual({
      minMg: 93_500,
      maxMg: 94_500,
    });
  });

  it("never goes below zero", () => {
    expect(toleranceBand(300, 500)).toEqual({ minMg: 0, maxMg: 800 });
  });

  it("is the target itself when the tolerance is zero", () => {
    expect(toleranceBand(94_000, 0)).toEqual({
      minMg: 94_000,
      maxMg: 94_000,
    });
  });
});

describe("a draft that cannot become a record", () => {
  it("needs an id", () => {
    expect(() => createWeighingRecord("  ", draft())).toThrow(
      weighingRecordInvalid("the record needs an id"),
    );
  });

  it("needs a session id", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ sessionId: "" })),
    ).toThrow(weighingRecordInvalid("the record needs a session id"));
  });

  it("needs a batch id", () => {
    expect(() => createWeighingRecord("rec-1", draft({ batchId: "" }))).toThrow(
      weighingRecordInvalid("the record needs a batch id"),
    );
  });

  it("needs a chemical id", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ chemicalId: "" })),
    ).toThrow(weighingRecordInvalid("the record needs a chemical id"));
  });

  it("needs the scale it was weighed on", () => {
    expect(() => createWeighingRecord("rec-1", draft({ scaleId: "" }))).toThrow(
      weighingRecordInvalid("the record needs the scale it was weighed on"),
    );
  });

  it("needs an operator", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ operatorId: "" })),
    ).toThrow(weighingRecordInvalid("the record needs an operator"));
  });

  it("needs the moment it was confirmed", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ confirmedAt: "" })),
    ).toThrow(
      weighingRecordInvalid("the record needs the moment it was confirmed"),
    );
  });

  it("needs a result the station knows", () => {
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({ result: "RECORDED" as WeightClassification }),
      ),
    ).toThrow(
      weighingRecordInvalid("the record needs a result the station knows"),
    );
  });

  it("needs a target that is a whole number of milligrams", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ targetMg: 94_000.5 })),
    ).toThrow(
      weighingRecordInvalid("the target is not a whole number of milligrams"),
    );
  });

  it("needs an actual weight that is a whole number of milligrams", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ actualMg: -1 })),
    ).toThrow(
      weighingRecordInvalid(
        "the actual weight is not a whole number of milligrams",
      ),
    );
  });

  it("needs a band that is a whole number of milligrams", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ toleranceMinMg: 93_500.5 })),
    ).toThrow(
      weighingRecordInvalid(
        "the tolerance band is not a whole number of milligrams",
      ),
    );
  });

  it("needs a band that is not inverted", () => {
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({ toleranceMinMg: 94_500, toleranceMaxMg: 93_500 }),
      ),
    ).toThrow(weighingRecordInvalid("the tolerance band is inverted"));
  });

  it("needs a tare that is a whole number of milligrams", () => {
    expect(() =>
      createWeighingRecord("rec-1", draft({ tareMg: 214_000.5 })),
    ).toThrow(
      weighingRecordInvalid("the tare is not a whole number of milligrams"),
    );
  });

  it("says what is missing", () => {
    const error = weighingRecordInvalid("the record needs an operator");

    expect(error.code).toBe("WEIGHING_RECORD_INVALID");
    expect(error.status).toBe(500);
    expect(error.details["reason"]).toBe("the record needs an operator");
  });
});
