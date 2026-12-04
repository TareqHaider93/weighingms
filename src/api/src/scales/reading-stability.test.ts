import { describe, expect, it } from "vitest";

import { isReadingStable, resolveStability } from "./reading-stability";

describe("the stability rule", () => {
  it("calls a reading stable when the device says the weight has settled", () => {
    expect(resolveStability(true)).toBe("STABLE");
    expect(isReadingStable(true)).toBe(true);
  });

  it("calls a reading settling while the weight is still moving", () => {
    expect(resolveStability(false)).toBe("SETTLING");
    expect(isReadingStable(false)).toBe(false);
  });

  it("treats a reading with no stable flag as not stable", () => {
    // The edge case the story names. The flag is the only evidence of a settled weight, and its
    // absence is not evidence: the honest answer is "still settling".
    expect(resolveStability(undefined)).toBe("SETTLING");
    expect(isReadingStable(undefined)).toBe(false);
  });

  it("treats a flag that is not a boolean as not stable", () => {
    // A device that answers "yes" has not said whether the weight has settled. The station does
    // not guess; it treats the answer as unreadable and keeps the operator on the safe side.
    const flag = "yes" as unknown as boolean;
    expect(resolveStability(flag)).toBe("SETTLING");
    expect(isReadingStable(flag)).toBe(false);
  });
});
