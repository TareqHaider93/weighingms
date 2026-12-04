import { ApiError } from "../../api/api-client";
import {
  unmetPreconditions,
  type Preconditions,
  type SessionComponent,
} from "../../api/weighing-session";
import type { TextReader } from "../../text/use-text";

/**
 * The precondition panel's logic: the three checks a weighing cannot start without, and what each
 * one says is missing.
 *
 * **The panel decides nothing about the checks.** The identity, the lot and the container are
 * established by the station, and the panel shows the states the station reports. What the panel
 * decides is only the **wording**: which message names the condition that is missing, so an
 * operator who looks at the panel knows what to do next.
 *
 * The three checks are independent of one another, and each row says so on its own: "the lot has
 * not been confirmed" is a different instruction from "the dyestuff has not been verified", and an
 * operator who is told only "not ready" has to guess which one to do first.
 */

/** The three checks, in the order the panel shows them. */
export const PRECONDITION_KINDS = ["identity", "lot", "container"] as const;

/** Which check a row is about. */
export type PreconditionKind = (typeof PRECONDITION_KINDS)[number];

/** Whether a value names one of the checks. */
export function isPreconditionKind(value: unknown): value is PreconditionKind {
  return (
    typeof value === "string" &&
    (PRECONDITION_KINDS as readonly string[]).includes(value)
  );
}

/**
 * Whether a check is met.
 *
 * The states are the station's own: the identity is `VERIFIED` or `UNVERIFIED`, the lot and the
 * container are `CONFIRMED` or `UNCONFIRMED`.
 */
export type PreconditionState =
  "VERIFIED" | "UNVERIFIED" | "CONFIRMED" | "UNCONFIRMED";

/** One row of the precondition panel. */
export interface PreconditionRow {
  /** Which check the row is about. */
  readonly kind: PreconditionKind;
  /** The name of the check, as the operator reads it. */
  readonly label: string;
  /** The state of the check, as the station reports it. */
  readonly state: PreconditionState;
  /** Whether the check is met. */
  readonly isMet: boolean;
  /**
   * The glyph beside the state.
   *
   * The state is never colour-only: the glyph's **shape** differs between met and unmet, so the
   * panel can be read in greyscale — which the unit brief asks for.
   */
  readonly glyph: string;
  /** What is missing, when the check is not met. Empty when it is met. */
  readonly missing: string;
  /** The value the check established, when it has one. */
  readonly value: string | null;
}

/** The precondition panel, as the screen shows it. */
export interface PreconditionModel {
  /** The three rows, in the order they are shown. */
  readonly rows: readonly PreconditionRow[];
  /** Whether every check is met. */
  readonly isReady: boolean;
  /** Whether any check is not met. */
  readonly hasMissing: boolean;
}

/**
 * The preconditions of a component.
 *
 * A session view from a station that does not carry the preconditions reads as three unmet checks
 * rather than as three met ones: a check that was never reported has not been established.
 */
export function preconditionsOf(
  component: SessionComponent | null,
): Preconditions {
  return component?.preconditions ?? unmetPreconditions();
}

/**
 * Builds the precondition panel.
 *
 * Each row names the condition that is missing. **The lot row names the proposed lot**, because
 * the operator's job is to confirm *that* lot, and "the lot has not been confirmed" alone does not
 * tell them which lot is on the clipboard.
 */
export function preconditionModel(
  component: SessionComponent | null,
  text: TextReader,
): PreconditionModel {
  const preconditions = preconditionsOf(component);

  const rows: PreconditionRow[] = [
    identityRow(preconditions, text),
    lotRow(preconditions, component, text),
    containerRow(preconditions, text),
  ];

  return {
    rows,
    isReady: rows.every((row) => row.isMet),
    hasMissing: rows.some((row) => !row.isMet),
  };
}

/** The identity row. */
function identityRow(
  preconditions: Preconditions,
  text: TextReader,
): PreconditionRow {
  const isMet = preconditions.identity.state === "VERIFIED";
  return {
    kind: "identity",
    label: text.t("preconditions.identity"),
    state: preconditions.identity.state,
    isMet,
    glyph: isMet
      ? text.t("preconditions.glyphs.met")
      : text.t("preconditions.glyphs.unmet"),
    missing: isMet ? "" : text.t("preconditions.missing.identity"),
    value: preconditions.identity.verifiedChemicalId,
  };
}

/** The lot row, which names the lot the operator is to confirm. */
function lotRow(
  preconditions: Preconditions,
  component: SessionComponent | null,
  text: TextReader,
): PreconditionRow {
  const isMet = preconditions.lot.state === "CONFIRMED";
  const proposed = component?.proposedLot ?? "";
  return {
    kind: "lot",
    label: text.t("preconditions.lot"),
    state: preconditions.lot.state,
    isMet,
    glyph: isMet
      ? text.t("preconditions.glyphs.met")
      : text.t("preconditions.glyphs.unmet"),
    missing: isMet
      ? ""
      : text.tf("preconditions.missing.lot", {
          lot: proposed,
        }),
    value: preconditions.lot.lot ?? (proposed === "" ? null : proposed),
  };
}

/** The container row. */
function containerRow(
  preconditions: Preconditions,
  text: TextReader,
): PreconditionRow {
  const isMet = preconditions.container.state === "CONFIRMED";
  return {
    kind: "container",
    label: text.t("preconditions.container"),
    state: preconditions.container.state,
    isMet,
    glyph: isMet
      ? text.t("preconditions.glyphs.met")
      : text.t("preconditions.glyphs.unmet"),
    missing: isMet ? "" : text.t("preconditions.missing.container"),
    value: preconditions.container.containerId ?? preconditions.container.tag,
  };
}

/**
 * The API's own code for a scan of the wrong dyestuff.
 *
 * It is read from the station's vocabulary rather than invented here: the API refuses a wrong
 * dyestuff with `IDENTITY_MISMATCH` and a `422`, and a mismatch is told apart from every other
 * refusal by that **code** rather than by the status — a `422` is also what a refused confirmation
 * comes back as, and showing a mismatch message for a confirmation refusal would be a lie.
 */
export const IDENTITY_MISMATCH_CODE = "IDENTITY_MISMATCH";

/**
 * Whether an error is a mismatch.
 *
 * The check is on the code alone, so a mismatch is recognised however the station answered it.
 */
export function isIdentityMismatch(error: unknown): boolean {
  return error instanceof ApiError && error.code === IDENTITY_MISMATCH_CODE;
}

/**
 * The chemical that was scanned when the station refused the identity.
 *
 * The refusal names both chemicals: the one the recipe asked for and the one that was scanned, so
 * the operator can see which label was in the reader. The name is the API's own.
 */
export function scannedCodeOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) {
    return null;
  }
  const scanned = error.details["scannedCode"];
  return typeof scanned === "string" && scanned !== "" ? scanned : null;
}
