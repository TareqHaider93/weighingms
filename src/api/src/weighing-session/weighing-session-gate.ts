import {
  WeightClassification,
  classify,
  createWeighingTarget,
  quantityFromMilligrams,
  type ScaleProfile,
  type Surplus,
  type WeightHints,
} from "@weighingms/shared";

import type { ConfirmationGate } from "../scales/confirmation-gate";

import type { SessionComponent } from "./weighing-session";

/**
 * The confirmation gate of the weighing session.
 *
 * The scale unit already owns a gate that answers the **scale-side** question: is the reading
 * stable, is the scale answering, is it in calibration. That gate is reused, not re-derived. This
 * module adds the **session-side** question: has the identity been verified, is the lot confirmed,
 * is a container confirmed, and does the confirmation name the scale the rule selects.
 *
 * The gate is a pure function. It judges the facts it is given and writes nothing, so the browser
 * may ask as often as it likes and an attempt writes its own record.
 */

/** The conditions that can block a confirmation (FR-24). */
export const CONFIRMATION_BLOCK_REASONS = [
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "WEIGHT_OUT_OF_TOLERANCE",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
] as const;

export type ConfirmationBlockReason =
  (typeof CONFIRMATION_BLOCK_REASONS)[number];

/** The station's answer to "may this weighing be confirmed?". */
export interface ConfirmationVerdict {
  /** Whether the confirmation may go ahead. */
  readonly canConfirm: boolean;
  /** Every condition that is missing. Empty when the confirmation may go ahead. */
  readonly reasons: readonly ConfirmationBlockReason[];
  /** The message the operator reads. Empty when the confirmation may go ahead. */
  readonly message: string;
  /** The scale the verdict is about, when one was selected. */
  readonly scaleId: string | null;
  /** The scale's name, for the message. */
  readonly scaleName: string | null;
  /** The submitted reading's classification, when a reading was submitted. */
  readonly classification: WeightClassification | null;
  /**
   * The surplus of the submitted reading, when it is over the band.
   *
   * It is the **shared kernel's** own `Surplus`, so the number the browser shows is the number the
   * kernel computed. Null when the reading is not over the band, and null when there was no reading
   * to judge.
   */
  readonly surplus: Surplus | null;
  /** The submitted reading, in whole milligrams. Null when no reading was submitted. */
  readonly netMg: number | null;
}

/**
 * The message the operator reads for each reason.
 *
 * The messages say what happened and what to do about it: an operator who is told only "not
 * allowed" cannot act.
 */
const MESSAGES: Readonly<Record<ConfirmationBlockReason, string>> = {
  NO_ACTIVE_COMPONENT:
    "No component is being weighed. Choose the component to weigh.",
  IDENTITY_UNVERIFIED:
    "The dyestuff has not been verified. Scan the dyestuff barcode of this component.",
  LOT_UNCONFIRMED:
    "The lot has not been confirmed. Confirm the lot for this dyestuff.",
  CONTAINER_UNCONFIRMED:
    "No container has been confirmed. Confirm or scan the container for this component.",
  WEIGHT_OUT_OF_TOLERANCE:
    "The weight is not within the tolerance for this component.",
  READING_NOT_STABLE:
    "The weight is still settling. Wait for the reading to settle.",
  SCALE_UNAVAILABLE:
    "The scale is not available. The weight on the screen is not a live reading.",
  SCALE_OUT_OF_CALIBRATION:
    "The scale is past its calibration date. Weigh on another scale or have this one calibrated.",
  WRONG_SCALE:
    "The confirmation names a scale that the rule did not select for this component.",
};

/**
 * The order the reasons are reported in.
 *
 * The order is the order in which the operator can act: what to establish first, then the reading,
 * then the scale. A refusal that lists the scale's calibration before the missing scan would send
 * the operator to the wrong place first.
 */
const REASON_ORDER: readonly ConfirmationBlockReason[] = [
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "WEIGHT_OUT_OF_TOLERANCE",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
];

/**
 * The result of judging a reading against a component's target.
 *
 * It is the shared kernel's own decision — the classification, the advisory hints and the surplus —
 * named here so the gate and the surplus report can pass it around without either of them
 * re-deriving it.
 */
export interface WeightJudgement {
  /** The three-state result of the reading. */
  readonly classification: WeightClassification;
  /** The advisory flags. Neither can change the classification. */
  readonly hints: WeightHints;
  /** The surplus, when the reading is over the band. Null otherwise. */
  readonly surplus: Surplus | null;
}

/**
 * Judges a reading against a component's target and tolerance.
 *
 * This is the **one** place in the API that turns a reading and a component into a classification,
 * a hint set and a surplus. The confirmation gate calls it, and so does the surplus report, so the
 * two can never disagree about the same reading: the browser can never be shown a surplus for a
 * reading the gate considers acceptable.
 *
 * The reading is judged against the component's own target and tolerance, on the scale the rule
 * selected. The scale's resolution is needed as well, because the kernel reads a reading that is
 * smaller than the scale's step as an impossible one.
 *
 * The approaching percentage is the configured one, already converted to the kernel's whole percent
 * (ADR-4). It is a whole number of percent, because the kernel refuses anything else.
 */
export function judgeReading(
  component: SessionComponent | null,
  scale: ScaleProfile | null,
  netMg: number | null,
  approachingPercent: number,
): WeightJudgement | null {
  if (component === null || scale === null || netMg === null) {
    return null;
  }
  const target = createWeighingTarget({
    targetMg: component.targetMg,
    toleranceMg: component.toleranceMg,
  });
  const result = classify(
    quantityFromMilligrams(netMg),
    target,
    scale,
    approachingPercent,
  );
  return {
    classification: result.classification,
    hints: result.hints,
    surplus: result.surplus,
  };
}

/** What the gate needs to know about the session. */
export interface GateSessionFacts {
  /** The component the operator is working on, or null when there is none. */
  readonly component: SessionComponent | null;
  /** The scale the rule selects for the component, when one was selected. */
  readonly scale: ScaleProfile | null;
  /** The scale the confirmation named, when the caller named one. */
  readonly requestedScaleId: string | null;
  /**
   * The reading the caller submitted, in whole milligrams.
   *
   * This is the reading that is judged. The scale's own held reading is never substituted for it
   * (the edge case of story 006): if the weight changed between the check and the save, the
   * submitted reading is the one evaluated.
   */
  readonly netMg: number | null;
  /** The scale-side gate's verdict, when the scale unit was asked. */
  readonly scaleGate: ConfirmationGate | null;
  /**
   * The approaching percentage, as a whole number of percent.
   *
   * The gate does not use the hints, so it does not care about this value; it passes it to the
   * shared judgement so that the gate and the surplus report judge the reading the same way. Zero
   * is the neutral value: with a zero gap the "approaching" hint never appears, and the hints never
   * change the classification in any case.
   */
  readonly approachingPercent?: number;
}

/**
 * Judges a confirmation attempt.
 *
 * Every reason is reported, not only the first one: the operator sees the whole picture at once,
 * and the station does not pretend that fixing one thing is enough when two are wrong.
 */
export function evaluateConfirmationVerdict(
  facts: GateSessionFacts,
): ConfirmationVerdict {
  const reasons: ConfirmationBlockReason[] = [];

  const component = facts.component;
  if (component === null) {
    reasons.push("NO_ACTIVE_COMPONENT");
  } else {
    if (component.preconditions.identity.state !== "VERIFIED") {
      reasons.push("IDENTITY_UNVERIFIED");
    }
    if (component.preconditions.lot.state !== "CONFIRMED") {
      reasons.push("LOT_UNCONFIRMED");
    }
    if (component.preconditions.container.state !== "CONFIRMED") {
      reasons.push("CONTAINER_UNCONFIRMED");
    }
  }

  // The reading is judged against the component's own target and tolerance, on the scale the rule
  // selected. The judgement is the shared one, so the surplus report reaches the same verdict about
  // the same reading.
  //
  // The gate passes an approaching percentage of zero because the gate asks about the conditions,
  // not about the hints. The hints never change the classification — that is the kernel's own
  // structural guarantee — so the two call sites agree about the reading that matters here.
  const judgement = judgeReading(
    component,
    facts.scale,
    facts.netMg,
    facts.approachingPercent ?? 0,
  );
  const classification = judgement?.classification ?? null;
  if (
    classification !== null &&
    classification !== WeightClassification.ACCEPTABLE
  ) {
    reasons.push("WEIGHT_OUT_OF_TOLERANCE");
  }

  // The scale-side reasons are the scale unit's own. Its "the reading is not acceptable" reason is
  // not used: this gate judges the reading itself and names it WEIGHT_OUT_OF_TOLERANCE, which is
  // the code the requirement asks for.
  const scaleGate = facts.scaleGate;
  if (scaleGate !== null) {
    if (scaleGate.reasons.includes("READING_NOT_STABLE")) {
      reasons.push("READING_NOT_STABLE");
    }
    if (scaleGate.reasons.includes("SCALE_UNAVAILABLE")) {
      reasons.push("SCALE_UNAVAILABLE");
    }
    if (scaleGate.reasons.includes("SCALE_OUT_OF_CALIBRATION")) {
      reasons.push("SCALE_OUT_OF_CALIBRATION");
    }
  }

  // A confirmation that names a scale the rule did not select is refused whatever else is true:
  // the operator may not choose the scale (FR-14).
  if (
    facts.requestedScaleId !== null &&
    facts.scale !== null &&
    facts.requestedScaleId !== facts.scale.id
  ) {
    reasons.push("WRONG_SCALE");
  }

  const ordered = REASON_ORDER.filter((reason) => reasons.includes(reason));

  return {
    canConfirm: ordered.length === 0,
    reasons: ordered,
    message:
      ordered.length === 0
        ? ""
        : ordered.map((reason) => MESSAGES[reason]).join(" "),
    scaleId: facts.scale?.id ?? null,
    scaleName: facts.scale?.name ?? null,
    classification,
    surplus: judgement?.surplus ?? null,
    netMg: facts.netMg,
  };
}

/** The reasons an override attempt can be refused (FR-26). */
export const OVERRIDE_BLOCK_REASONS = [
  "OVERRIDE_NOT_ALLOWED",
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
] as const;

export type OverrideBlockReason = (typeof OVERRIDE_BLOCK_REASONS)[number];

/**
 * The station's answer to "may this out-of-tolerance weighing be overridden?".
 *
 * It is the confirmation verdict with one reason removed: `WEIGHT_OUT_OF_TOLERANCE`, the reason the
 * override exists for. Every other reason stands, because a supervisor judges the **weight** and
 * not the instrument nor the missing evidence.
 */
export interface OverrideVerdict {
  /** Whether the override may go ahead. */
  readonly canOverride: boolean;
  /** Every condition that is missing. Empty when the override may go ahead. */
  readonly reasons: readonly OverrideBlockReason[];
  /** The message the operator reads. Empty when the override may go ahead. */
  readonly message: string;
  /** The scale the verdict is about, when one was selected. */
  readonly scaleId: string | null;
  /** The scale's name, for the message. */
  readonly scaleName: string | null;
  /** The submitted reading's classification, when a reading was submitted. */
  readonly classification: WeightClassification | null;
  /** The submitted reading, in whole milligrams. Null when no reading was submitted. */
  readonly netMg: number | null;
}

/**
 * The message the operator reads for each reason.
 *
 * The messages say what happened and what to do about it, as the confirmation gate's do.
 */
const OVERRIDE_MESSAGES: Readonly<Record<OverrideBlockReason, string>> = {
  OVERRIDE_NOT_ALLOWED:
    "This weight is within the tolerance, so it does not need an override. Confirm it instead.",
  NO_ACTIVE_COMPONENT:
    "No component is being weighed. Choose the component to weigh.",
  IDENTITY_UNVERIFIED:
    "The dyestuff has not been verified. Scan the dyestuff barcode of this component.",
  LOT_UNCONFIRMED:
    "The lot has not been confirmed. Confirm the lot for this dyestuff.",
  CONTAINER_UNCONFIRMED:
    "No container has been confirmed. Confirm or scan the container for this component.",
  READING_NOT_STABLE:
    "The weight is still settling. Wait for the reading to settle.",
  SCALE_UNAVAILABLE:
    "The scale is not available. The weight on the screen is not a live reading.",
  SCALE_OUT_OF_CALIBRATION:
    "The scale is past its calibration date. Weigh on another scale or have this one calibrated.",
  WRONG_SCALE:
    "The override names a scale that the rule did not select for this component.",
};

/**
 * The order the override's reasons are reported in.
 *
 * The order is the order in which the operator can act: whether the weighing needs an override at
 * all comes first, then the preconditions, then the scale.
 */
const OVERRIDE_REASON_ORDER: readonly OverrideBlockReason[] = [
  "OVERRIDE_NOT_ALLOWED",
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
];

/**
 * Judges an override attempt.
 *
 * The confirmation gate is **reused**, not re-derived: the same facts are asked about and the same
 * reasons come back. The override removes exactly one of them — `WEIGHT_OUT_OF_TOLERANCE` — and
 * adds one of its own: `OVERRIDE_NOT_ALLOWED`, for a weighing that is within the tolerance and so
 * does not need an override at all.
 *
 * The gate is a pure function. It judges the facts it is given and writes nothing, so the browser
 * may ask as often as it likes and an attempt writes its own record.
 */
export function evaluateOverrideVerdict(
  facts: GateSessionFacts,
): OverrideVerdict {
  const confirmation = evaluateConfirmationVerdict(facts);

  const reasons: OverrideBlockReason[] = [];

  // A weighing that is within the tolerance does not need an override. The ordinary confirmation
  // is the right path, and an override on such a record would say something false.
  if (
    confirmation.classification !== null &&
    confirmation.classification === WeightClassification.ACCEPTABLE
  ) {
    reasons.push("OVERRIDE_NOT_ALLOWED");
  }

  // Every other reason the confirmation gate found stands: the missing evidence and the
  // instrument's own conditions. A supervisor judges the weight, not the scale.
  for (const reason of confirmation.reasons) {
    if (reason === "WEIGHT_OUT_OF_TOLERANCE") {
      // This is the reason the override exists for, so it is removed.
      continue;
    }
    reasons.push(reason);
  }

  const ordered = OVERRIDE_REASON_ORDER.filter((reason) =>
    reasons.includes(reason),
  );

  return {
    canOverride: ordered.length === 0,
    reasons: ordered,
    message:
      ordered.length === 0
        ? ""
        : ordered.map((reason) => OVERRIDE_MESSAGES[reason]).join(" "),
    scaleId: confirmation.scaleId,
    scaleName: confirmation.scaleName,
    classification: confirmation.classification,
    netMg: confirmation.netMg,
  };
}
