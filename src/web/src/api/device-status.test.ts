import { describe, expect, it } from "vitest";

import {
  isDeviceId,
  isDeviceState,
  toStrip,
  type DeviceStatusSnapshot,
} from "./device-status";

/** A snapshot as the API sends it, with the states the test wants. */
function snapshotOf(
  states: Partial<Record<string, string>>,
): DeviceStatusSnapshot {
  const ids = ["precision", "heavy-duty", "scanner", "printer", "orgatex"];
  return {
    devices: ids.map((deviceId) => ({
      deviceId: deviceId as DeviceStatusSnapshot["devices"][number]["deviceId"],
      label: `label for ${deviceId}`,
      state: (states[deviceId] ??
        "READY") as DeviceStatusSnapshot["devices"][number]["state"],
      lastSeenAt: "2026-12-04T09:00:00.000Z",
      checkedAt: "2026-12-04T09:00:00.000Z",
    })),
    orgatexLinkAt: "2026-12-04T09:00:00.000Z",
    readAt: "2026-12-04T09:00:00.000Z",
  };
}

describe("the device status types", () => {
  it("knows the five things the strip carries", () => {
    expect(isDeviceId("precision")).toBe(true);
    expect(isDeviceId("heavy-duty")).toBe(true);
    expect(isDeviceId("scanner")).toBe(true);
    expect(isDeviceId("printer")).toBe(true);
    expect(isDeviceId("orgatex")).toBe(true);
  });

  it("does not know a thing that is not one of the five", () => {
    expect(isDeviceId("keyboard")).toBe(false);
    expect(isDeviceId(null)).toBe(false);
  });

  it("knows the three states", () => {
    expect(isDeviceState("READY")).toBe(true);
    expect(isDeviceState("UNAVAILABLE")).toBe(true);
    expect(isDeviceState("UNKNOWN")).toBe(true);
    expect(isDeviceState("DOWN")).toBe(false);
  });
});

describe("turning the API's snapshot into the strip", () => {
  it("shows the five things, in the strip's own order", () => {
    const strip = toStrip(snapshotOf({}));

    expect(strip.indicators.map((indicator) => indicator.deviceId)).toEqual([
      "precision",
      "heavy-duty",
      "scanner",
      "printer",
      "orgatex",
    ]);
  });

  it("keeps the state the API reported", () => {
    const strip = toStrip(snapshotOf({ scanner: "UNAVAILABLE" }));

    const scanner = strip.indicators.find(
      (indicator) => indicator.deviceId === "scanner",
    );
    expect(scanner?.state).toBe("UNAVAILABLE");
  });

  it("shows a state it does not recognise as unknown, rather than dropping it", () => {
    const strip = toStrip(snapshotOf({ printer: "ON_FIRE" }));

    const printer = strip.indicators.find(
      (indicator) => indicator.deviceId === "printer",
    );
    expect(printer?.state).toBe("UNKNOWN");
  });

  it("shows a device the API did not mention as unknown, rather than leaving it out", () => {
    const strip = toStrip({
      devices: [],
      orgatexLinkAt: null,
      readAt: "2026-12-04T09:00:00.000Z",
    });

    expect(strip.indicators).toHaveLength(5);
    expect(
      strip.indicators.every((indicator) => indicator.state === "UNKNOWN"),
    ).toBe(true);
  });

  it("keeps the OrgaTEX link time and the moment the snapshot was taken", () => {
    const strip = toStrip(snapshotOf({}));

    expect(strip.orgatexLinkAt).toBe("2026-12-04T09:00:00.000Z");
    expect(strip.readAt).toBe("2026-12-04T09:00:00.000Z");
  });

  it("keeps a null link time as null", () => {
    const strip = toStrip({
      devices: [],
      orgatexLinkAt: null,
      readAt: "2026-12-04T09:00:00.000Z",
    });

    expect(strip.orgatexLinkAt).toBeNull();
  });
});
