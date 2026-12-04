import { describe, expect, it } from "vitest";

import {
  ALL_WITHIN_TOLERANCE,
  OVERRIDE_PREFIX,
  statusLineFor,
} from "./ticket-status-line";

describe("statusLineFor", () => {
  it("says ALL WITHIN TOLERANCE when there is no override", () => {
    expect(statusLineFor(undefined)).toBe("ALL WITHIN TOLERANCE");
    expect(statusLineFor(undefined)).toBe(ALL_WITHIN_TOLERANCE);
  });

  it("never says ALL WITHIN TOLERANCE when there is an override", () => {
    const line = statusLineFor({
      reason: "Scale drift",
      authorizedBy: "M. Ndlovu",
    });

    expect(line).not.toBe(ALL_WITHIN_TOLERANCE);
  });

  it("names the override and its reason", () => {
    const line = statusLineFor({
      reason: "Scale drift",
      authorizedBy: "M. Ndlovu",
    });

    expect(line).toBe("OVERRIDE: Scale drift");
    expect(line.startsWith(OVERRIDE_PREFIX)).toBe(true);
  });

  it("still says OVERRIDE when the reason is empty", () => {
    const line = statusLineFor({ reason: "   ", authorizedBy: "M. Ndlovu" });

    expect(line).toBe("OVERRIDE");
  });
});
