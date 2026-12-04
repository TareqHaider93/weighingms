import { describe, expect, it } from "vitest";

import { createFaultStore } from "./fault-store";
import type { FaultTarget } from "./fault-target";

describe("createFaultStore", () => {
  it("starts with every dummy available", () => {
    const store = createFaultStore();

    expect(store.list()).toEqual([]);
    expect(store.isAvailable("scale")).toBe(true);
    expect(store.isAvailable("orgatex")).toBe(true);
    expect(store.isAvailable("scanner")).toBe(true);
    expect(store.isAvailable("printer")).toBe(true);
  });

  it("makes a dummy unavailable while its fault is active", () => {
    const store = createFaultStore();

    store.inject({
      target: "scanner",
      kind: "DEVICE_UNAVAILABLE",
      message: "The scanner is unavailable",
    });

    expect(store.isAvailable("scanner")).toBe(false);
    expect(store.find("scanner")).toEqual({
      target: "scanner",
      kind: "DEVICE_UNAVAILABLE",
      message: "The scanner is unavailable",
    });
  });

  it("makes the dummy available again once the fault is cleared", () => {
    const store = createFaultStore();
    store.inject({
      target: "scanner",
      kind: "DEVICE_UNAVAILABLE",
      message: "The scanner is unavailable",
    });

    store.clear("scanner");

    expect(store.isAvailable("scanner")).toBe(true);
    expect(store.find("scanner")).toBeUndefined();
  });

  it("clears a target that has no fault without complaining", () => {
    const store = createFaultStore();

    expect(() => store.clear("printer")).not.toThrow();
    expect(store.find("printer")).toBeUndefined();
  });

  it("keeps the faults of two targets apart", () => {
    const store = createFaultStore();

    store.inject({
      target: "orgatex",
      kind: "ORGTEX_LINK_DOWN",
      message: "The OrgaTEX link is down",
    });
    store.inject({
      target: "printer",
      kind: "PAPER_OUT",
      message: "The printer is out of paper",
    });

    expect(store.isAvailable("orgatex")).toBe(false);
    expect(store.isAvailable("printer")).toBe(false);
    expect(store.isAvailable("scale")).toBe(true);

    store.clear("orgatex");

    expect(store.isAvailable("orgatex")).toBe(true);
    expect(store.isAvailable("printer")).toBe(false);
  });

  it("replaces the fault of a target that already has one", () => {
    const store = createFaultStore();

    store.inject({
      target: "scale",
      kind: "SCALE_DISCONNECTED",
      message: "The scale is disconnected",
    });
    store.inject({
      target: "scale",
      kind: "SCALE_JAMMED",
      message: "The scale is jammed",
    });

    expect(store.list()).toHaveLength(1);
    expect(store.find("scale")?.kind).toBe("SCALE_JAMMED");
  });

  it("lists the faults in a fixed target order, so the panel does not shuffle", () => {
    const store = createFaultStore();

    store.inject({
      target: "printer",
      kind: "PAPER_OUT",
      message: "The printer is out of paper",
    });
    store.inject({
      target: "scale",
      kind: "SCALE_DISCONNECTED",
      message: "The scale is disconnected",
    });

    expect(store.list().map((fault) => fault.target)).toEqual([
      "scale",
      "printer",
    ]);
  });

  it("forgets every fault on reset", () => {
    const store = createFaultStore();
    store.inject({
      target: "scale",
      kind: "SCALE_DISCONNECTED",
      message: "The scale is disconnected",
    });
    store.inject({
      target: "scanner",
      kind: "DEVICE_UNAVAILABLE",
      message: "The scanner is unavailable",
    });

    store.reset();

    expect(store.list()).toEqual([]);
    expect(store.isAvailable("scale")).toBe(true);
    expect(store.isAvailable("scanner")).toBe(true);
  });

  it("reports a target that was never faulted as available", () => {
    const store = createFaultStore();

    const target: FaultTarget = "scale";

    expect(store.find(target)).toBeUndefined();
    expect(store.isAvailable(target)).toBe(true);
  });
});
