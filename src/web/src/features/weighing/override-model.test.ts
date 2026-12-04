import { describe, expect, it } from "vitest";

import { ApiError } from "../../api/api-client";
import { createTextReader } from "../../text/use-text";
import {
  INVALID_CREDENTIALS_CODE,
  OVERRIDE_REASON_MISSING_CODE,
  emptyOverrideDraft,
  isCredentialsRefused,
  isReasonRefused,
  labelOf,
  overrideFormState,
  overrideRequest,
  type OverrideDraft,
} from "./override-model";

/**
 * The tests of the supervisor override form.
 *
 * **The form says what is missing rather than letting the station refuse it**, and **the PIN is
 * the supervisor's own secret**: it is sent once, in the request body, and it is never kept.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** A draft with all three fields filled in. */
const COMPLETE: OverrideDraft = {
  badgeId: "SUP-7",
  pin: "4711",
  reason: "Dyestuff out of stock; supervisor approved the overage.",
};

describe("the override form's state", () => {
  it("may not be sent while it is empty", () => {
    const model = overrideFormState(emptyOverrideDraft(), TEXT);

    expect(model.canSubmit).toBe(false);
    expect(model.missing).toEqual(["badge", "pin", "reason"]);
  });

  it("names every field that is missing", () => {
    const model = overrideFormState(
      { badgeId: "SUP-7", pin: "", reason: "" },
      TEXT,
    );

    expect(model.missing).toEqual(["pin", "reason"]);
    expect(model.missingLabels).toEqual([
      TEXT.t("override.pinLabel"),
      TEXT.t("override.reasonLabel"),
    ]);
  });

  it("may be sent once the badge, the PIN and a reason are all there", () => {
    const model = overrideFormState(COMPLETE, TEXT);

    expect(model.canSubmit).toBe(true);
    expect(model.missing).toEqual([]);
  });

  it("refuses a blank reason, because a blank reason is not a reason", () => {
    const model = overrideFormState({ ...COMPLETE, reason: "" }, TEXT);

    expect(model.canSubmit).toBe(false);
    expect(model.missing).toEqual(["reason"]);
  });

  it("refuses a reason that is only whitespace", () => {
    // The reason is the accountability: an empty one defeats the purpose of the whole flow.
    const model = overrideFormState({ ...COMPLETE, reason: "   " }, TEXT);

    expect(model.canSubmit).toBe(false);
  });

  it("refuses a blank badge and a blank PIN", () => {
    expect(
      overrideFormState({ ...COMPLETE, badgeId: "  " }, TEXT).missing,
    ).toEqual(["badge"]);
    expect(overrideFormState({ ...COMPLETE, pin: "" }, TEXT).missing).toEqual([
      "pin",
    ]);
  });

  it("names each field as the operator reads it", () => {
    expect(labelOf("badge", TEXT)).toBe(TEXT.t("override.badgeLabel"));
    expect(labelOf("pin", TEXT)).toBe(TEXT.t("override.pinLabel"));
    expect(labelOf("reason", TEXT)).toBe(TEXT.t("override.reasonLabel"));
  });
});

describe("the request the form sends", () => {
  it("carries the badge, the PIN, the reason and the reading", () => {
    const request = overrideRequest(COMPLETE, 100_000);

    expect(request).toEqual({
      badgeId: "SUP-7",
      pin: "4711",
      reason: "Dyestuff out of stock; supervisor approved the overage.",
      netMg: 100_000,
    });
  });

  it("trims the badge and the reason, because a stray space is not part of them", () => {
    const request = overrideRequest(
      { badgeId: " SUP-7 ", pin: "4711", reason: "  Approved.  " },
      100_000,
    );

    expect(request.badgeId).toBe("SUP-7");
    expect(request.reason).toBe("Approved.");
  });

  it("does not trim the PIN, because the station is the judge of it", () => {
    // A PIN is the supervisor's own secret: the UI changes nothing about it.
    const request = overrideRequest({ ...COMPLETE, pin: " 4711 " }, 100_000);

    expect(request.pin).toBe(" 4711 ");
  });
});

describe("a refused override", () => {
  it("knows the station's code for credentials that are not right", () => {
    const error = new ApiError(INVALID_CREDENTIALS_CODE, "not right", {
      status: 403,
    });

    expect(isCredentialsRefused(error)).toBe(true);
  });

  it("knows the station's code for a reason that is missing", () => {
    const error = new ApiError(OVERRIDE_REASON_MISSING_CODE, "no reason", {
      status: 400,
    });

    expect(isReasonRefused(error)).toBe(true);
  });

  it("does not put the credentials in the message", () => {
    // The error's code says what happened; the table says what the operator reads. The PIN is in
    // neither.
    const error = new ApiError(INVALID_CREDENTIALS_CODE, "not right", {
      status: 403,
      details: { badgeId: "SUP-7" },
    });

    expect(error.message).not.toContain("4711");
    expect(isCredentialsRefused(error)).toBe(true);
  });

  it("does not call an ordinary failure a refusal of the credentials", () => {
    expect(isCredentialsRefused(new Error("network"))).toBe(false);
    expect(isReasonRefused(new ApiError("OTHER", "other"))).toBe(false);
  });
});
