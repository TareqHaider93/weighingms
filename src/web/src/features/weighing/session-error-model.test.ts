import { describe, expect, it } from "vitest";

import { ApiError } from "../../api/api-client";
import {
  sessionOpenFailureOf,
  sessionOwnerNameOf,
} from "./session-error-model";

/**
 * The tests of the session-error model: which refusal the station made, and whose name goes with
 * it.
 *
 * **The code is what is read, never the message.** The API's message is prose the station may
 * reword at any time, so a model that keyed on it would break the day the station did. These tests
 * therefore give every error a message that says nothing at all, and check that the *code* alone
 * is enough.
 */

describe("the session-error model", () => {
  it("names a batch another operator has open", () => {
    const error = new ApiError("SESSION_OWNED_BY_ANOTHER_OPERATOR", "No", {
      status: 409,
    });

    expect(sessionOpenFailureOf(error)).toBe("ownedByAnother");
  });

  it("names a batch the station does not know", () => {
    const error = new ApiError("BATCH_NOT_FOUND", "No", { status: 404 });

    expect(sessionOpenFailureOf(error)).toBe("batchNotFound");
  });

  it("names an empty recipe", () => {
    const error = new ApiError("SESSION_RECIPE_EMPTY", "No", { status: 502 });

    expect(sessionOpenFailureOf(error)).toBe("recipeEmpty");
  });

  it("names a missing operator", () => {
    const error = new ApiError("SESSION_OWNER_MISSING", "No", { status: 401 });

    expect(sessionOpenFailureOf(error)).toBe("noOperator");
  });

  it("names a station that cannot be reached", () => {
    const error = new ApiError("STATION_UNREACHABLE", "No", {
      isUnreachable: true,
    });

    expect(sessionOpenFailureOf(error)).toBe("unreachable");
  });

  it("falls back for a refusal the station did not name", () => {
    const error = new ApiError("SOMETHING_ELSE", "No");

    expect(sessionOpenFailureOf(error)).toBe("unknown");
  });

  it("falls back for a failure that is not an API error at all", () => {
    expect(sessionOpenFailureOf(new Error("boom"))).toBe("unknown");
  });

  it("reads the owner's name from the details", () => {
    const error = new ApiError("SESSION_OWNED_BY_ANOTHER_OPERATOR", "No", {
      status: 409,
      details: { batchId: "B-24187", operatorName: "R. Karim" },
    });

    expect(sessionOwnerNameOf(error)).toBe("R. Karim");
  });

  it("has no owner to name when the station did not say one", () => {
    const error = new ApiError("SESSION_OWNED_BY_ANOTHER_OPERATOR", "No", {
      status: 409,
    });

    expect(sessionOwnerNameOf(error)).toBeNull();
  });

  it("has no owner to name for any other refusal", () => {
    const error = new ApiError("BATCH_NOT_FOUND", "No", {
      details: { operatorName: "R. Karim" },
    });

    expect(sessionOwnerNameOf(error)).toBeNull();
  });
});
