import { describe, expect, it } from "vitest";

import { DummyError } from "../dummy-error";

import {
  FAULT_TARGETS,
  isFaultTarget,
  parseFaultRequest,
  type FaultRequest,
} from "./fault-target";

describe("fault targets", () => {
  it("names the four dummies a fault can be injected on", () => {
    expect(FAULT_TARGETS).toEqual(["scale", "orgatex", "scanner", "printer"]);
  });

  it("recognises a target it knows", () => {
    expect(isFaultTarget("scale")).toBe(true);
    expect(isFaultTarget("orgatex")).toBe(true);
    expect(isFaultTarget("scanner")).toBe(true);
    expect(isFaultTarget("printer")).toBe(true);
  });

  it("does not recognise a target it does not know", () => {
    expect(isFaultTarget("weighing-station")).toBe(false);
    expect(isFaultTarget("")).toBe(false);
  });
});

describe("parseFaultRequest", () => {
  it("reads a target with the default kind and message", () => {
    const request = parseFaultRequest({ target: "scanner" });

    expect(request.target).toBe("scanner");
    expect(request.kind).toBe("DEVICE_UNAVAILABLE");
    expect(request.message).toBe("The scanner is unavailable");
  });

  it("reads a target with its own kind and message", () => {
    const request = parseFaultRequest({
      target: "orgatex",
      kind: "ORGTEX_LINK_DOWN",
      message: "The OrgaTEX link is down",
    });

    expect(request).toEqual({
      target: "orgatex",
      kind: "ORGTEX_LINK_DOWN",
      message: "The OrgaTEX link is down",
    });
  });

  it("refuses a body that is not an object", () => {
    expect(() => parseFaultRequest("scale")).toThrow(DummyError);
    expect(() => parseFaultRequest(undefined)).toThrow(DummyError);
  });

  it("refuses a request without a target", () => {
    expect(() => parseFaultRequest({})).toThrow(DummyError);
  });

  it("refuses a target it does not know", () => {
    expect(() => parseFaultRequest({ target: "printer-2" })).toThrow(
      DummyError,
    );
  });

  it("refuses a blank kind or message rather than storing an empty cause", () => {
    expect(() => parseFaultRequest({ target: "scale", kind: "  " })).toThrow(
      DummyError,
    );
    expect(() => parseFaultRequest({ target: "scale", message: "" })).toThrow(
      DummyError,
    );
  });

  it("reports a refusal as a 400 with a machine-readable code", () => {
    let caught: unknown;
    try {
      parseFaultRequest({ target: "printer-2" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(DummyError);
    expect((caught as DummyError).status).toBe(400);
    expect((caught as DummyError).code).toBe("INVALID_FAULT");
  });

  it("keeps the default kind when only the message is given", () => {
    const request: FaultRequest = parseFaultRequest({
      target: "printer",
      message: "The printer is out of paper",
    });

    expect(request.kind).toBe("DEVICE_UNAVAILABLE");
    expect(request.message).toBe("The printer is out of paper");
  });
});
