import { describe, expect, it } from "vitest";

import { ApiError } from "../../api/api-client";
import type { SessionComponent } from "../../api/weighing-session";
import { createTextReader } from "../../text/use-text";
import {
  IDENTITY_MISMATCH_CODE,
  isIdentityMismatch,
  preconditionModel,
  scannedCodeOf,
} from "./precondition-model";

/**
 * The tests of the precondition panel's wording.
 *
 * The panel decides nothing about the checks: the station establishes the identity, the lot and
 * the container, and the panel shows the states the station reports. What the panel decides is the
 * **wording** — which message names the condition that is missing — so these tests are about that.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** A component whose three checks are all unmet. */
const UNMET: SessionComponent = {
  chemicalId: "DYE-4471",
  name: "Remazol Yellow RGB",
  kind: "DYE",
  sequence: 3,
  targetMg: 94_000,
  toleranceMg: 500,
  proposedLot: "2026-0387",
  state: "ACTIVE",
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
};

/** A component whose three checks are all met. */
const MET: SessionComponent = {
  ...UNMET,
  preconditions: {
    identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
    lot: { state: "CONFIRMED", lot: "2026-0387" },
    container: {
      state: "CONFIRMED",
      containerId: "C-0091",
      tag: "TAG-0091",
      type: "bucket",
      tareMg: 214_000,
    },
  },
};

describe("the precondition panel's wording", () => {
  it("names what is missing on each of the three checks", () => {
    const model = preconditionModel(UNMET, TEXT);

    const identity = model.rows.find((row) => row.kind === "identity");
    const lot = model.rows.find((row) => row.kind === "lot");
    const container = model.rows.find((row) => row.kind === "container");

    expect(identity?.missing).toBe(TEXT.t("preconditions.missing.identity"));
    expect(lot?.missing).toBe(
      TEXT.tf("preconditions.missing.lot", { lot: "2026-0387" }),
    );
    expect(container?.missing).toBe(TEXT.t("preconditions.missing.container"));
  });

  it("names the proposed lot, so the operator knows which lot to confirm", () => {
    const model = preconditionModel(UNMET, TEXT);
    const lot = model.rows.find((row) => row.kind === "lot");

    // The row carries the lot number itself, not only a sentence about it.
    expect(lot?.missing).toContain("2026-0387");
    expect(lot?.value).toBe("2026-0387");
  });

  it("says nothing is missing when every check is met", () => {
    const model = preconditionModel(MET, TEXT);

    expect(model.isReady).toBe(true);
    expect(model.hasMissing).toBe(false);
    for (const row of model.rows) {
      expect(row.missing).toBe("");
      expect(row.isMet).toBe(true);
    }
  });

  it("tells a met check from an unmet one by its glyph, without any colour", () => {
    const unmet = preconditionModel(UNMET, TEXT);
    const met = preconditionModel(MET, TEXT);

    const glyphOf = (
      model: ReturnType<typeof preconditionModel>,
      kind: string,
    ): string => model.rows.find((row) => row.kind === kind)?.glyph ?? "";

    // Two different shapes, so the panel can be read in greyscale.
    expect(glyphOf(unmet, "identity")).not.toBe(glyphOf(met, "identity"));
    expect(glyphOf(unmet, "identity")).not.toBe("");
  });

  it("shows the three checks in the order the panel shows them", () => {
    const model = preconditionModel(UNMET, TEXT);

    expect(model.rows.map((row) => row.kind)).toEqual([
      "identity",
      "lot",
      "container",
    ]);
  });

  it("reads a session that carries no preconditions as three unmet checks", () => {
    // A check that was never reported has not been established. The component is built without the
    // field at all — that is what a station that does not report the preconditions sends.
    const withoutPreconditions: SessionComponent = {
      chemicalId: UNMET.chemicalId,
      name: UNMET.name,
      kind: UNMET.kind,
      sequence: UNMET.sequence,
      targetMg: UNMET.targetMg,
      toleranceMg: UNMET.toleranceMg,
      proposedLot: UNMET.proposedLot,
      state: UNMET.state,
    };

    const model = preconditionModel(withoutPreconditions, TEXT);

    expect(model.isReady).toBe(false);
    expect(model.rows.every((row) => !row.isMet)).toBe(true);
  });

  it("reads no component as three unmet checks rather than three met ones", () => {
    const model = preconditionModel(null, TEXT);

    expect(model.isReady).toBe(false);
    expect(model.hasMissing).toBe(true);
  });

  it("carries the identity's own chemical once it is verified", () => {
    const model = preconditionModel(MET, TEXT);
    const identity = model.rows.find((row) => row.kind === "identity");

    expect(identity?.value).toBe("DYE-4471");
  });
});

describe("the wrong-dyestuff message", () => {
  it("tells a mismatch apart from any other refusal, by the station's own code", () => {
    const mismatch = new ApiError(IDENTITY_MISMATCH_CODE, "not this one", {
      status: 422,
    });
    const other = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
    });

    // A refusal is also a 422, so the status alone cannot tell the two apart.
    expect(mismatch.status).toBe(other.status);
    expect(isIdentityMismatch(mismatch)).toBe(true);
    expect(isIdentityMismatch(other)).toBe(false);
  });

  it("does not call an ordinary failure a mismatch", () => {
    expect(isIdentityMismatch(new Error("network"))).toBe(false);
    expect(isIdentityMismatch(null)).toBe(false);
    expect(isIdentityMismatch("IDENTITY_MISMATCH")).toBe(false);
  });

  it("reads the code that was scanned out of the refusal", () => {
    const error = new ApiError(IDENTITY_MISMATCH_CODE, "not this one", {
      status: 422,
      details: { scannedCode: "DYE-1180" },
    });

    expect(scannedCodeOf(error)).toBe("DYE-1180");
  });

  it("has no scanned code when the refusal named none", () => {
    const error = new ApiError(IDENTITY_MISMATCH_CODE, "not this one", {
      status: 422,
    });

    expect(scannedCodeOf(error)).toBeNull();
  });
});
