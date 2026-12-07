import { describe, expect, it } from "vitest";

import { barcodeBars } from "./barcode-bars";

describe("the ticket's barcode bars", () => {
  it("draws the same pattern for the same barcode, so a label does not change shape", () => {
    expect(barcodeBars("B-24187")).toEqual(barcodeBars("B-24187"));
  });

  it("draws a different pattern for a different barcode", () => {
    expect(barcodeBars("B-24187")).not.toEqual(barcodeBars("B-24188"));
  });

  it("draws the asked-for number of bars", () => {
    expect(barcodeBars("B-24187")).toHaveLength(52);
    expect(barcodeBars("B-24187", 10)).toHaveLength(10);
  });

  it("draws every bar one, two or three pixels wide", () => {
    for (const width of barcodeBars("B-24187")) {
      expect([1, 2, 3]).toContain(width);
    }
  });

  it("draws a pattern for an empty barcode rather than nothing at all", () => {
    expect(barcodeBars("")).toHaveLength(52);
  });
});
