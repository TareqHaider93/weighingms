import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  createWeighingRecord,
  isWeighingResult,
  toleranceBand,
  weighingRecordInvalid,
  WEIGHING_RESULTS,
  type RecordOverride,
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
    override: null,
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

describe("the authorisation an overridden record carries", () => {
  /** An authorisation a supervisor gave for an out-of-tolerance weighing. */
  function override(overrides: Partial<RecordOverride> = {}): RecordOverride {
    return {
      supervisorId: "sup-1",
      supervisorName: "S. Rahman",
      reason: "Customer approved the short weight",
      authorizedAt: "2026-12-04T09:38:00.000Z",
      ...overrides,
    };
  }

  it("is carried by the record", () => {
    const record = createWeighingRecord(
      "rec-1",
      draft({
        result: WeightClassification.UNDER,
        override: override(),
      }),
    );

    expect(record.override?.supervisorId).toBe("sup-1");
  });

  it("keeps the result a measurement of where the weight fell", () => {
    // `UNDER`, `ACCEPTABLE` and `OVER` say where the weight fell; the authorisation says how the
    // weighing was accepted. The record carries both, and neither is turned into the other.
    const record = createWeighingRecord(
      "rec-1",
      draft({
        result: WeightClassification.UNDER,
        override: override(),
      }),
    );

    expect(record.result).toBe(WeightClassification.UNDER);
  });

  it("needs a supervisor", () => {
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          override: override({ supervisorId: "  " }),
        }),
      ),
    ).toThrow(weighingRecordInvalid("the override needs a supervisor"));
  });

  it("needs a reason", () => {
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          override: override({ reason: "   " }),
        }),
      ),
    ).toThrow(weighingRecordInvalid("the override needs a reason"));
  });

  it("needs the moment it was authorised", () => {
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          override: override({ authorizedAt: "" }),
        }),
      ),
    ).toThrow(
      weighingRecordInvalid("the override needs the moment it was authorised"),
    );
  });

  it("does not carry the authorised reading a second time", () => {
    // The reading that was authorised is already on the record as `actualMg`, and its
    // classification is the record's `result`. Carrying either of them inside the authorisation as
    // well would put the same fact in two places, and two places that could disagree.
    const record = createWeighingRecord(
      "rec-1",
      draft({
        result: WeightClassification.UNDER,
        actualMg: 92_000,
        override: override(),
      }),
    );

    expect(record.actualMg).toBe(92_000);
    expect(record.result).toBe(WeightClassification.UNDER);
    expect(Object.keys(record.override ?? {})).toEqual([
      "supervisorId",
      "supervisorName",
      "reason",
      "authorizedAt",
    ]);
  });

  it("cannot say the weighing was within the tolerance", () => {
    // A weighing that was accepted on a supervisor's judgement was out of tolerance. A record
    // that claims otherwise would be wrong.
    expect(() =>
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.ACCEPTABLE,
          override: override(),
        }),
      ),
    ).toThrow(
      weighingRecordInvalid(
        "an overridden weighing was not within the tolerance",
      ),
    );
  });

  it("is never a fourth classification", () => {
    // The shared kernel knows three measurements and no more. The authorisation is a field of the
    // record, not a new result.
    expect(WEIGHING_RESULTS).toHaveLength(3);
    expect(
      WEIGHING_RESULTS.every((result) => (result as string) !== "OVERRIDDEN"),
    ).toBe(true);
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
