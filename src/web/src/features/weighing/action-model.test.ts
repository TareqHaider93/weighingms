import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { ApiError } from "../../api/api-client";
import type { ConfirmationVerdict } from "../../api/weighing-session-gate";
import { createTextReader } from "../../text/use-text";
import {
  actionModel,
  canConfirmNow,
  confirmRefusal,
  disabledReasons,
  isRecordAlreadyExists,
  reasonText,
  type ActionModelInput,
} from "./action-model";

/**
 * The tests of the action keys' states.
 *
 * **The OK key's state is the server's answer, not the UI's own rule.** The gate's verdict and the
 * reading's classification are two separate facts and both are needed: the gate is read without a
 * reading, so it knows about the conditions and not about the weight; the reading knows about the
 * weight and not about the missing scans.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** A verdict that lets the confirmation go ahead. */
const ALLOWED: ConfirmationVerdict = {
  canConfirm: true,
  reasons: [],
  message: "",
  scaleId: "precision",
  scaleName: "Precision Scale",
  classification: null,
  surplus: null,
  netMg: null,
};

/** A verdict that blocks the confirmation for two conditions. */
const BLOCKED: ConfirmationVerdict = {
  ...ALLOWED,
  canConfirm: false,
  reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
  message: "This weighing cannot be confirmed yet",
};

/** The input of a screen whose conditions are all met and whose reading is acceptable. */
const READY: ActionModelInput = {
  verdict: ALLOWED,
  classification: WeightClassification.ACCEPTABLE,
  isPreconditionReady: true,
  isWorking: false,
  hasComponent: true,
};

describe("the OK key's state", () => {
  it("is enabled when the gate allows it and the reading is acceptable", () => {
    expect(canConfirmNow(READY)).toBe(true);
  });

  it("is disabled when the result is not acceptable", () => {
    expect(
      canConfirmNow({
        ...READY,
        classification: WeightClassification.OVER,
      }),
    ).toBe(false);
    expect(
      canConfirmNow({
        ...READY,
        classification: WeightClassification.UNDER,
      }),
    ).toBe(false);
  });

  it("is disabled when a precondition is missing", () => {
    expect(canConfirmNow({ ...READY, isPreconditionReady: false })).toBe(false);
  });

  it("is disabled when the gate says no, even though the reading is acceptable", () => {
    expect(canConfirmNow({ ...READY, verdict: BLOCKED })).toBe(false);
  });

  it("is disabled when there is no component to weigh", () => {
    expect(canConfirmNow({ ...READY, hasComponent: false })).toBe(false);
  });

  it("is disabled while the station is busy", () => {
    expect(canConfirmNow({ ...READY, isWorking: true })).toBe(false);
  });

  it("is disabled when the gate has not answered yet", () => {
    // A missing verdict is not permission: the gate's rule is the station's, and the UI does not
    // stand in for it.
    expect(canConfirmNow({ ...READY, verdict: null })).toBe(false);
  });

  it("is disabled when there is no reading at all", () => {
    // No reading means no classification, and the confirmation cannot be judged without one.
    expect(canConfirmNow({ ...READY, classification: null })).toBe(false);
  });
});

describe("the reasons the OK key is disabled", () => {
  it("lists every reason the station named, not only the first", () => {
    const reasons = disabledReasons({ ...READY, verdict: BLOCKED }, TEXT);

    expect(reasons).toContain(TEXT.t("actions.reasons.LOT_UNCONFIRMED"));
    expect(reasons).toContain(TEXT.t("actions.reasons.CONTAINER_UNCONFIRMED"));
  });

  it("says why the key is disabled when the reading is out of tolerance", () => {
    const reasons = disabledReasons(
      { ...READY, classification: WeightClassification.OVER },
      TEXT,
    );

    expect(reasons).toContain(
      TEXT.t("actions.reasons.WEIGHT_OUT_OF_TOLERANCE"),
    );
  });

  it("says why the key is disabled when a precondition is missing", () => {
    const reasons = disabledReasons(
      { ...READY, isPreconditionReady: false },
      TEXT,
    );

    expect(reasons).toContain(TEXT.t("actions.reasons.PRECONDITIONS_MISSING"));
  });

  it("shows a reason the table does not know as the station wrote it", () => {
    // A reason this build cannot word must still be visible: a refusal that cannot be read is
    // worse than one that names a condition the table has no word for.
    const reasons = disabledReasons(
      {
        ...READY,
        verdict: {
          ...BLOCKED,
          reasons: ["A_CONDITION_THIS_BUILD_DOES_NOT_KNOW"],
        },
      },
      TEXT,
    );

    expect(reasons).toContain("A_CONDITION_THIS_BUILD_DOES_NOT_KNOW");
  });

  it("lists no reason when nothing is wrong", () => {
    expect(disabledReasons(READY, TEXT)).toEqual([]);
  });

  it("says why the key is disabled when no reading has arrived", () => {
    const reasons = disabledReasons({ ...READY, classification: null }, TEXT);

    expect(reasons).toContain(TEXT.t("actions.reasons.NO_READING"));
  });

  it("says why the key is disabled when the gate has not answered", () => {
    const reasons = disabledReasons({ ...READY, verdict: null }, TEXT);

    expect(reasons).toContain(TEXT.t("actions.reasons.GATE_UNKNOWN"));
  });
});

describe("the wording of a reason", () => {
  it("uses the table's word for a reason the table knows", () => {
    expect(reasonText("LOT_UNCONFIRMED", TEXT)).toBe(
      TEXT.t("actions.reasons.LOT_UNCONFIRMED"),
    );
  });

  it("falls back to the station's own words for a reason it does not know", () => {
    expect(reasonText("SOMETHING_NEW", TEXT)).toBe("SOMETHING_NEW");
  });
});

describe("the other three keys", () => {
  it("are reachable while a component is being weighed and the station is idle", () => {
    const model = actionModel(READY, TEXT);

    expect(model.canRetare).toBe(true);
    expect(model.canQuit).toBe(true);
    expect(model.canOverride).toBe(true);
  });

  it("are unreachable while the station is busy", () => {
    const model = actionModel({ ...READY, isWorking: true }, TEXT);

    expect(model.canRetare).toBe(false);
    expect(model.canQuit).toBe(false);
    expect(model.canOverride).toBe(false);
  });

  it("are unreachable when there is no component", () => {
    const model = actionModel({ ...READY, hasComponent: false }, TEXT);

    expect(model.canRetare).toBe(false);
    expect(model.canQuit).toBe(false);
    expect(model.canOverride).toBe(false);
  });

  it("say the same thing the key's own state says", () => {
    // The states and the reasons are decided together, so they cannot disagree about why.
    const model = actionModel({ ...READY, verdict: BLOCKED }, TEXT);

    expect(model.canConfirm).toBe(false);
    expect(model.disabledReasons.length).toBeGreaterThan(0);
  });
});

describe("a refused confirmation", () => {
  it("reads every reason the station gave, out of the refusal's own details", () => {
    // The station puts the reasons flat in the refusal's details.
    const error = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
      details: {
        reasons: ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"],
        message: "This weighing cannot be confirmed yet",
      },
    });

    const refusal = confirmRefusal(error);

    expect(refusal.isRefusal).toBe(true);
    expect(refusal.reasons).toEqual([
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
    expect(refusal.message).toBe("This weighing cannot be confirmed yet");
  });

  it("reads the reasons out of a nested verdict too", () => {
    // The accepted answer carries its verdict nested; both of the station's shapes must be read.
    const error = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
      details: {
        verdict: {
          reasons: ["WEIGHT_OUT_OF_TOLERANCE"],
          message: "The weight is not within the tolerance for this component",
        },
      },
    });

    const refusal = confirmRefusal(error);

    expect(refusal.reasons).toEqual(["WEIGHT_OUT_OF_TOLERANCE"]);
    expect(refusal.message).toBe(
      "The weight is not within the tolerance for this component",
    );
  });

  it("is still a refusal when it carries no reasons at all", () => {
    const error = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
    });

    const refusal = confirmRefusal(error);

    // A refusal must never be mistaken for a success.
    expect(refusal.isRefusal).toBe(true);
    expect(refusal.reasons).toEqual([]);
  });

  it("is not a refusal when the failure was not the station's", () => {
    const refusal = confirmRefusal(new Error("the network went away"));

    expect(refusal.isRefusal).toBe(false);
    expect(refusal.reasons).toEqual([]);
    expect(refusal.message).toBeNull();
  });

  it("drops a reason that is not a string", () => {
    const error = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
      details: { reasons: ["LOT_UNCONFIRMED", 7, null] },
    });

    expect(confirmRefusal(error).reasons).toEqual(["LOT_UNCONFIRMED"]);
  });

  it("keeps the codes as the station wrote them", () => {
    const error = new ApiError("CONFIRMATION_REFUSED", "not yet", {
      status: 422,
      details: { reasons: ["A_CODE_THIS_BUILD_DOES_NOT_KNOW"] },
    });

    expect(confirmRefusal(error).codes).toEqual([
      "A_CODE_THIS_BUILD_DOES_NOT_KNOW",
    ]);
  });
});

describe("the second press of OK", () => {
  it("knows the station's code for a record that already exists", () => {
    const error = new ApiError("WEIGHING_RECORD_EXISTS", "already weighed", {
      status: 409,
    });

    expect(isRecordAlreadyExists(error)).toBe(true);
    expect(isRecordAlreadyExists(new ApiError("OTHER", "other"))).toBe(false);
  });
});
