import { describe, expect, it } from "vitest";

import { eligibilityFor } from "./batch-eligibility";

describe("the batch eligibility rule", () => {
  it("lets a released batch be started", () => {
    expect(eligibilityFor("RELEASED")).toEqual({ selectable: true });
  });

  it("lets a weighing batch be resumed", () => {
    expect(eligibilityFor("WEIGHING")).toEqual({ selectable: true });
  });

  it("refuses a queued batch with the reason Not released", () => {
    expect(eligibilityFor("QUEUED")).toEqual({
      selectable: false,
      reason: "Not released",
    });
  });

  it("refuses a weighed batch with the reason Already weighed", () => {
    expect(eligibilityFor("WEIGHED")).toEqual({
      selectable: false,
      reason: "Already weighed",
    });
  });

  it("refuses a cancelled batch with the reason Cancelled", () => {
    expect(eligibilityFor("CANCELLED")).toEqual({
      selectable: false,
      reason: "Cancelled",
    });
  });

  it("refuses a status it does not know, rather than failing", () => {
    const eligibility = eligibilityFor("SOMETHING_ELSE");

    expect(eligibility.selectable).toBe(false);
    expect(eligibility.reason).toEqual(expect.any(String));
    expect(eligibility.reason).not.toBe("");
  });

  it("gives a reason only when the batch cannot be started", () => {
    expect(eligibilityFor("RELEASED").reason).toBeUndefined();
    expect(eligibilityFor("WEIGHING").reason).toBeUndefined();
  });
});
