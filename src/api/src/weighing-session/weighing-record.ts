import { AppError, WeightClassification } from "@weighingms/shared";

/**
 * The immutable weighing record: what was weighed, for which batch, and who weighed it.
 *
 * The record is a **snapshot**. It carries the target, the band, the scale, the lot and the
 * container as they were at the moment of the confirmation, so a recipe edited afterwards, a
 * container taken out of service afterwards and a scale recalibrated afterwards do not change it.
 *
 * The record is not part of the weighing session. The session is working state that changes every
 * minute; the record is a fact about the past that does not. It therefore has its own repository,
 * whose interface has no update and no delete — the immutability is in the shape of the port, not
 * only in the implementation.
 */

/** The results a confirmed weighing can carry. */
export const WEIGHING_RESULTS = [
  WeightClassification.ACCEPTABLE,
  WeightClassification.UNDER,
  WeightClassification.OVER,
] as const;

export type WeighingResult = (typeof WEIGHING_RESULTS)[number];

/** Whether a value is a result the station knows. */
export function isWeighingResult(value: unknown): value is WeighingResult {
  return (WEIGHING_RESULTS as readonly unknown[]).includes(value);
}

/**
 * A supervisor's authorisation of an out-of-tolerance weighing, as the record carries it.
 *
 * It is the same fact the session's component carries (bolt 024's `OverrideAuthorisation`), copied
 * into the record at the moment of the weighing so the record is a self-contained snapshot.
 *
 * The authorisation is **not** a fourth classification. `UNDER`, `ACCEPTABLE` and `OVER` say where
 * the weight fell; the authorisation says how the weighing was accepted. The record carries both,
 * one as its `result` and one as this field (ADR-1 and ADR-2 of bolt 026).
 *
 * It carries only what the record does not already say: **who** authorised the weighing, **why**
 * and **when**. The authorised reading is on the record already, as `actualMg`, and the reading's
 * classification is its `result` — carrying either of them here as well would put the same fact in
 * two places, and two places that could disagree.
 */
export interface RecordOverride {
  /** The supervisor who authorised the weighing. */
  readonly supervisorId: string;
  /** The supervisor's name. */
  readonly supervisorName: string;
  /** Why the weighing was accepted. Never empty and never blank. */
  readonly reason: string;
  /** When the supervisor authorised it, as an ISO timestamp. */
  readonly authorizedAt: string;
}

/**
 * The acceptable band of a weighing, as two absolute edges in whole milligrams.
 *
 * FR-25 asks for "tolerance minimum and maximum (snapshot)". Storing the two edges rather than a
 * target and a tolerance means a reader never has to compute anything to know what was acceptable
 * at the time — and the target and the tolerance it was derived from may have changed since.
 */
export interface ToleranceBand {
  /** The lowest acceptable weight, in whole milligrams. Never below zero. */
  readonly minMg: number;
  /** The highest acceptable weight, in whole milligrams. */
  readonly maxMg: number;
}

/**
 * The band of a target with a tolerance around it.
 *
 * The lower edge is clamped at zero, because a negative weight is not a weight. The clamp only ever
 * happens on an impossible band — a tolerance wider than the target — and it makes every number on
 * the record non-negative.
 */
export function toleranceBand(
  targetMg: number,
  toleranceMg: number,
): ToleranceBand {
  return {
    minMg: Math.max(0, targetMg - toleranceMg),
    maxMg: targetMg + toleranceMg,
  };
}

/** The facts a record is built from, before it is a record. */
export interface WeighingRecordDraft {
  /** The weighing session the weighing belongs to. */
  readonly sessionId: string;
  /** The batch the session is for. */
  readonly batchId: string;
  /** The recipe the component was weighed against. */
  readonly recipeId: string;
  /** The name of that recipe. */
  readonly recipeName: string;
  /** The chemical that was weighed. */
  readonly chemicalId: string;
  /** Its name. */
  readonly chemicalName: string;
  /** The quantity the recipe asked for, in whole milligrams. */
  readonly targetMg: number;
  /** The confirmed reading, in whole milligrams. */
  readonly actualMg: number;
  /** The lowest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMinMg: number;
  /** The highest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMaxMg: number;
  /** The scale the rule selected and the reading was taken on. */
  readonly scaleId: string;
  /** That scale's name. */
  readonly scaleName: string;
  /** How the confirmed reading classified. */
  readonly result: WeighingResult;
  /** The lot the operator confirmed. */
  readonly lot: string;
  /** The container that was confirmed. */
  readonly containerId: string;
  /** The tag of that container, as a scanner reads it. */
  readonly containerTag: string;
  /** The tare of that container, in whole milligrams. */
  readonly tareMg: number;
  /** The operator who weighed it. */
  readonly operatorId: string;
  /** That operator's name. */
  readonly operatorName: string;
  /** When it was confirmed, as an ISO timestamp. */
  readonly confirmedAt: string;
  /**
   * The supervisor's authorisation of this weighing, or null when it was accepted on its weight.
   *
   * The presence of an authorisation is what makes the record an **overridden** record: the
   * summary reads it as the component's status `OVERRIDDEN`, and the ticket's status line names
   * it. It is written once, with the record, and is never edited (ADR-1 and ADR-2 of bolt 026).
   */
  readonly override: RecordOverride | null;
}

/** One immutable record of a confirmed weighing. */
export interface WeighingRecord extends WeighingRecordDraft {
  /** The record's own id. */
  readonly recordId: string;
  /** The record this one corrects, or null when it corrects nothing. */
  readonly correctsRecordId: string | null;
}

/**
 * A draft that cannot become a record.
 *
 * The message says what is missing, because a record that says "unknown" about its own scale or
 * its own operator is a record that cannot be trusted.
 */
export function weighingRecordInvalid(reason: string): AppError {
  return new AppError(
    "WEIGHING_RECORD_INVALID",
    "The weighing record is not valid",
    {
      status: 500,
      details: { reason },
    },
  );
}

/** Whether a value is a whole number of milligrams of zero or more (ADR-1). */
function isWholeMg(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Turns a draft into a record.
 *
 * The draft is the seam between "the facts of the weighing" and "the immutable thing that is
 * stored". The factory is the only place a record is made, so every record that exists went
 * through the same checks.
 */
export function createWeighingRecord(
  recordId: string,
  draft: WeighingRecordDraft,
  correctsRecordId: string | null = null,
): WeighingRecord {
  if (recordId.trim() === "") {
    throw weighingRecordInvalid("the record needs an id");
  }
  if (draft.sessionId.trim() === "") {
    throw weighingRecordInvalid("the record needs a session id");
  }
  if (draft.batchId.trim() === "") {
    throw weighingRecordInvalid("the record needs a batch id");
  }
  if (draft.chemicalId.trim() === "") {
    throw weighingRecordInvalid("the record needs a chemical id");
  }
  if (draft.scaleId.trim() === "") {
    throw weighingRecordInvalid("the record needs the scale it was weighed on");
  }
  if (draft.operatorId.trim() === "") {
    throw weighingRecordInvalid("the record needs an operator");
  }
  if (draft.confirmedAt.trim() === "") {
    throw weighingRecordInvalid("the record needs the moment it was confirmed");
  }
  if (!isWeighingResult(draft.result)) {
    throw weighingRecordInvalid("the record needs a result the station knows");
  }
  if (!isWholeMg(draft.targetMg)) {
    throw weighingRecordInvalid(
      "the target is not a whole number of milligrams",
    );
  }
  if (!isWholeMg(draft.actualMg)) {
    throw weighingRecordInvalid(
      "the actual weight is not a whole number of milligrams",
    );
  }
  if (!isWholeMg(draft.toleranceMinMg) || !isWholeMg(draft.toleranceMaxMg)) {
    throw weighingRecordInvalid(
      "the tolerance band is not a whole number of milligrams",
    );
  }
  if (draft.toleranceMinMg > draft.toleranceMaxMg) {
    throw weighingRecordInvalid("the tolerance band is inverted");
  }
  if (!isWholeMg(draft.tareMg)) {
    throw weighingRecordInvalid("the tare is not a whole number of milligrams");
  }

  const override = draft.override;
  if (override !== null) {
    // An authorisation that cannot be read would say nothing about the weighing, and a record
    // that claims to be overridden without saying who authorised it would be a lie. The rule is
    // the same as the session's own (bolt 024): the reason is never blank.
    if (override.supervisorId.trim() === "") {
      throw weighingRecordInvalid("the override needs a supervisor");
    }
    if (override.reason.trim() === "") {
      throw weighingRecordInvalid("the override needs a reason");
    }
    if (override.authorizedAt.trim() === "") {
      throw weighingRecordInvalid(
        "the override needs the moment it was authorised",
      );
    }
    // A weighing that was accepted on a supervisor's judgement was out of tolerance. A record
    // that claims to be overridden and says it was acceptable would be wrong.
    if (draft.result === WeightClassification.ACCEPTABLE) {
      throw weighingRecordInvalid(
        "an overridden weighing was not within the tolerance",
      );
    }
  }

  return {
    recordId,
    ...draft,
    correctsRecordId,
  };
}
