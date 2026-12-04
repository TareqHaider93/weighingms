import { describe, expect, it } from "vitest";

import { DummyError } from "../dummy-error";
import { parseScanTrigger, SCAN_TYPES } from "./scan-event";

describe("parseScanTrigger", () => {
  it.each(SCAN_TYPES)("accepts the scan type %s", (type) => {
    const trigger = parseScanTrigger({ type, code: "B-24187" });

    expect(trigger).toEqual({ type, code: "B-24187" });
  });

  it("keeps the code exactly as it was scanned", () => {
    const trigger = parseScanTrigger({
      type: "DYESTUFF_BARCODE",
      code: "  DYE-1180/2026-0341 ",
    });

    expect(trigger.code).toBe("  DYE-1180/2026-0341 ");
  });

  it("accepts an unknown code, because the consumer decides what it means", () => {
    const trigger = parseScanTrigger({
      type: "BATCH_CARD",
      code: "B-00000",
    });

    expect(trigger).toEqual({ type: "BATCH_CARD", code: "B-00000" });
  });

  it("refuses an unknown scan type with 400", () => {
    expect(() =>
      parseScanTrigger({ type: "LOT_TAG", code: "X-1" }),
    ).toThrowError(
      expect.objectContaining({
        status: 400,
        code: "INVALID_SCAN_TYPE",
      }) as unknown as DummyError,
    );
  });

  it("refuses a missing type with 400", () => {
    expect(() => parseScanTrigger({ code: "X-1" })).toThrowError(
      expect.objectContaining({ code: "INVALID_SCAN_TYPE" }),
    );
  });

  it("refuses a missing code with 400", () => {
    expect(() => parseScanTrigger({ type: "OPERATOR_BADGE" })).toThrowError(
      expect.objectContaining({ code: "INVALID_SCAN_CODE" }),
    );
  });

  it("refuses a blank code with 400", () => {
    expect(() =>
      parseScanTrigger({ type: "CONTAINER_TAG", code: "   " }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_SCAN_CODE" }));
  });

  it("refuses a body that is not an object with 400", () => {
    expect(() => parseScanTrigger("B-24187")).toThrowError(
      expect.objectContaining({ code: "INVALID_SCAN" }),
    );
  });

  it("refuses a body that is missing with 400", () => {
    expect(() => parseScanTrigger(undefined)).toThrowError(
      expect.objectContaining({ code: "INVALID_SCAN" }),
    );
  });
});
