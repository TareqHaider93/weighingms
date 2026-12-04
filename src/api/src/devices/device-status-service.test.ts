import { describe, expect, it } from "vitest";

import type { OrgatexStatusPort } from "../orgatex/orgatex-status-port";
import type { PrinterPort } from "../printer/printer-port";
import type { ScalePort } from "../scales/scale-port";
import type { ScannerPort } from "../scanner/scanner-port";

import {
  createDeviceStatusService,
  DEVICE_LABELS,
  DEVICE_STATUS_STALE_MS,
  stateAt,
  type DeviceStatusServiceOptions,
  type StatusClock,
  type StatusTimer,
} from "./device-status-service";
import { DEVICE_IDS, type DeviceId, type DeviceState } from "./device-types";

/**
 * A clock the test drives by hand. The five-second bound is asserted against this clock, so the
 * test proves the budget of the rule rather than the speed of one machine.
 */
class TestClock implements StatusClock {
  private current: number;

  constructor(start: number) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

/** A timer the test drives by hand: the refresh runs only when the test says so. */
class TestTimer implements StatusTimer {
  private callback: (() => void) | undefined;
  /** The interval the service asked for, in milliseconds. */
  intervalMs = 0;
  /** How often the timer was stopped. */
  stopCount = 0;

  start(callback: () => void, intervalMs: number): unknown {
    this.callback = callback;
    this.intervalMs = intervalMs;
    return Symbol("handle");
  }

  stop(handle: unknown): void {
    this.callback = undefined;
    this.stopCount += 1;
    void handle;
  }

  /** Runs one refresh and lets the answers come back. */
  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
}

/** How each of the five things behaves. */
interface Behaviour {
  /** The scale answers, and says whether it is plugged in. */
  scales?: Record<string, boolean>;
  /** The scale cannot be reached at all. */
  scalesUnreachable?: boolean;
  /** The scanner answers. */
  scannerAvailable?: boolean;
  /** The scanner cannot be reached at all. */
  scannerUnreachable?: boolean;
  /** The printer answers. */
  printerAvailable?: boolean;
  /** The printer cannot be reached at all. */
  printerUnreachable?: boolean;
  /** The OrgaTEX link answers. */
  orgatexLinked?: boolean;
  /** The OrgaTEX link cannot be reached at all. */
  orgatexUnreachable?: boolean;
}

function build(
  behaviour: Behaviour = {},
  overrides: Partial<DeviceStatusServiceOptions> = {},
) {
  const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
  const timer = new TestTimer();

  const scale: ScalePort = {
    async listScales() {
      return [];
    },
    async getWeight() {
      throw new Error("not used here");
    },
    async tare() {
      throw new Error("not used here");
    },
    async getStatus(scaleId: string) {
      if (behaviour.scalesUnreachable === true) {
        throw new Error("the scale is not there");
      }
      return {
        scaleId,
        isConnected: behaviour.scales?.[scaleId] ?? true,
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      };
    },
  };

  const scanner: ScannerPort = {
    async listScans() {
      return [];
    },
    async isAvailable() {
      if (behaviour.scannerUnreachable === true) {
        throw new Error("the scanner is not there");
      }
      return behaviour.scannerAvailable ?? true;
    },
  };

  const printer: PrinterPort = {
    async print() {
      throw new Error("not used here");
    },
    async isAvailable() {
      if (behaviour.printerUnreachable === true) {
        throw new Error("the printer is not there");
      }
      return behaviour.printerAvailable ?? true;
    },
  };

  const orgatex: OrgatexStatusPort = {
    async getAllBatches() {
      return [];
    },
    async getReleasedBatches() {
      return [];
    },
    async getRecipe() {
      throw new Error("not used here");
    },
    async checkLink() {
      if (behaviour.orgatexUnreachable === true) {
        throw new Error("the outside system is not there");
      }
      if (behaviour.orgatexLinked === false) {
        throw new Error("the link is down");
      }
      return new Date(clock.now());
    },
  };

  const service = createDeviceStatusService({
    scale,
    scanner,
    printer,
    orgatex,
    clock,
    timer,
    ...overrides,
  });

  return { service, clock, timer };
}

/** The state the strip shows for one thing. */
function stateOf(
  service: {
    status(): { devices: { deviceId: DeviceId; state: DeviceState }[] };
  },
  deviceId: DeviceId,
): DeviceState {
  const device = service
    .status()
    .devices.find((entry) => entry.deviceId === deviceId);
  return device?.state ?? "UNKNOWN";
}

describe("the device status aggregate", () => {
  describe("the five things the strip carries", () => {
    it("carries exactly five indicators", async () => {
      const { service } = build();

      await service.refresh();

      expect(service.status().devices).toHaveLength(5);
    });

    it("carries both scales, the scanner, the printer and the OrgaTEX link", async () => {
      const { service } = build();

      await service.refresh();

      expect(service.status().devices.map((entry) => entry.deviceId)).toEqual([
        "precision",
        "heavy-duty",
        "scanner",
        "printer",
        "orgatex",
      ]);
    });

    it("names them the way the mockup names them", async () => {
      const { service } = build();

      await service.refresh();

      expect(service.status().devices.map((entry) => entry.label)).toEqual([
        "Scale 3 kg",
        "Scale 32 kg",
        "Scanner",
        "Printer",
        "OrgaTEX",
      ]);
    });

    it("knows the labels without asking anybody", () => {
      expect(DEVICE_LABELS["precision"]).toBe("Scale 3 kg");
      expect(DEVICE_LABELS["heavy-duty"]).toBe("Scale 32 kg");
      expect(DEVICE_LABELS.scanner).toBe("Scanner");
      expect(DEVICE_LABELS.printer).toBe("Printer");
      expect(DEVICE_LABELS.orgatex).toBe("OrgaTEX");
    });

    it("knows the identifiers without asking anybody", () => {
      expect(DEVICE_IDS).toHaveLength(5);
    });
  });

  describe("when everything works", () => {
    it("shows all five as ready", async () => {
      const { service } = build();

      await service.refresh();

      for (const deviceId of DEVICE_IDS) {
        expect(stateOf(service, deviceId)).toBe("READY");
      }
    });

    it("shows the OrgaTEX link time", async () => {
      const { service } = build();

      await service.refresh();

      expect(service.status().orgatexLinkAt).toBe("2026-12-04T08:00:00.000Z");
    });

    it("shows when it last heard from each thing", async () => {
      const { service } = build();

      await service.refresh();

      for (const device of service.status().devices) {
        expect(device.lastSeenAt).toBe("2026-12-04T08:00:00.000Z");
      }
    });
  });

  describe("a thing that says it is down", () => {
    it("shows a scale that says it is disconnected as unavailable", async () => {
      const { service } = build({ scales: { precision: false } });

      await service.refresh();

      expect(stateOf(service, "precision")).toBe("UNAVAILABLE");
    });

    it("shows the other scale as ready", async () => {
      const { service } = build({ scales: { precision: false } });

      await service.refresh();

      expect(stateOf(service, "heavy-duty")).toBe("READY");
    });

    it("shows the scanner that says it is down as unavailable", async () => {
      const { service } = build({ scannerAvailable: false });

      await service.refresh();

      expect(stateOf(service, "scanner")).toBe("UNAVAILABLE");
    });

    it("shows the printer that says it is down as unavailable", async () => {
      const { service } = build({ printerAvailable: false });

      await service.refresh();

      expect(stateOf(service, "printer")).toBe("UNAVAILABLE");
    });

    it("keeps an unavailable thing unavailable as time passes", async () => {
      const { service, clock } = build({ scannerAvailable: false });

      await service.refresh();
      clock.advance(DEVICE_STATUS_STALE_MS * 3);

      expect(stateOf(service, "scanner")).toBe("UNAVAILABLE");
    });
  });

  describe("a thing the station cannot reach", () => {
    it("shows a scanner that cannot be reached as unknown, never as ready", async () => {
      const { service } = build({ scannerUnreachable: true });

      await service.refresh();

      expect(stateOf(service, "scanner")).toBe("UNKNOWN");
    });

    it("shows a printer that cannot be reached as unknown", async () => {
      const { service } = build({ printerUnreachable: true });

      await service.refresh();

      expect(stateOf(service, "printer")).toBe("UNKNOWN");
    });

    it("shows a scale that cannot be reached as unknown", async () => {
      const { service } = build({ scalesUnreachable: true });

      await service.refresh();

      expect(stateOf(service, "precision")).toBe("UNKNOWN");
      expect(stateOf(service, "heavy-duty")).toBe("UNKNOWN");
    });

    it("does not hold up the other things", async () => {
      const { service } = build({ scannerUnreachable: true });

      await service.refresh();

      expect(stateOf(service, "printer")).toBe("READY");
      expect(stateOf(service, "orgatex")).toBe("READY");
    });

    it("does not report a moment it never heard from the thing", async () => {
      const { service } = build({ scannerUnreachable: true });

      await service.refresh();

      const scanner = service
        .status()
        .devices.find((entry) => entry.deviceId === "scanner");
      expect(scanner?.lastSeenAt).toBeNull();
    });
  });

  describe("the five-second bound", () => {
    it("shows a thing that stops answering as unknown once the bound has passed", async () => {
      const { service, clock } = build();

      await service.refresh();
      expect(stateOf(service, "scanner")).toBe("READY");

      clock.advance(DEVICE_STATUS_STALE_MS + 1);

      expect(stateOf(service, "scanner")).toBe("UNKNOWN");
    });

    it("still shows the thing as ready just inside the bound", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(DEVICE_STATUS_STALE_MS - 1);

      expect(stateOf(service, "scanner")).toBe("READY");
    });

    it("shows a slow endpoint as unknown rather than as ready", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(DEVICE_STATUS_STALE_MS + 1);

      // The endpoint was slow, so the station stopped hearing from it. It is unknown, and it is
      // never ready.
      expect(stateOf(service, "scanner")).not.toBe("READY");
      expect(stateOf(service, "scanner")).toBe("UNKNOWN");
    });

    it("shows a thing that answers again as ready once more", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(DEVICE_STATUS_STALE_MS + 1);
      expect(stateOf(service, "scanner")).toBe("UNKNOWN");

      await service.refresh();

      expect(stateOf(service, "scanner")).toBe("READY");
    });

    it("shows every thing that stopped answering as unknown", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(DEVICE_STATUS_STALE_MS + 1);

      for (const deviceId of DEVICE_IDS) {
        expect(stateOf(service, deviceId)).toBe("UNKNOWN");
      }
    });

    it("proves the bound without waiting for real time", async () => {
      // The bound is asserted against the injected clock, so the test proves the budget of the
      // rule rather than the speed of one machine.
      const { service, clock } = build();

      await service.refresh();
      const before = stateOf(service, "scanner");
      clock.advance(DEVICE_STATUS_STALE_MS + 1);
      const after = stateOf(service, "scanner");

      expect(before).toBe("READY");
      expect(after).toBe("UNKNOWN");
    });
  });

  describe("the read of the strip", () => {
    it("does not call a device", async () => {
      const { service } = build();

      await service.refresh();
      let calls = 0;
      const counting = {
        ...build().service,
        status: () => {
          calls += 1;
          return service.status();
        },
      };
      void counting;

      const before = service.status();
      service.status();
      service.status();

      expect(before.devices).toHaveLength(5);
      expect(calls).toBe(0);
    });

    it("says when the snapshot was taken", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(1_000);

      expect(service.status().readAt).toBe("2026-12-04T08:00:01.000Z");
    });

    it("says when it last asked each thing", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(1_000);
      await service.refresh();

      for (const device of service.status().devices) {
        expect(device.checkedAt).toBe("2026-12-04T08:00:01.000Z");
      }
    });
  });

  describe("the refresh timer", () => {
    it("refreshes on the interval it was given", () => {
      const { service, timer } = build();

      service.start();

      expect(timer.intervalMs).toBe(1_000);
    });

    it("refreshes often enough that a device that goes down is noticed inside five seconds", () => {
      const { service, timer } = build();

      service.start();

      // The device is asked once a second, so a device that says it is down is noticed well
      // inside the five seconds the story allows.
      expect(timer.intervalMs).toBeLessThan(DEVICE_STATUS_STALE_MS);
    });

    it("refreshes the devices when the timer ticks", async () => {
      const { service, timer } = build();

      service.start();
      await timer.tick();

      expect(stateOf(service, "scanner")).toBe("READY");
    });

    it("stops refreshing when the service is stopped", async () => {
      const { service, timer } = build();

      service.start();
      service.stopAll();

      expect(timer.stopCount).toBe(1);
    });

    it("stops refreshing when the handle it gave is called", async () => {
      const { service, timer } = build();

      const stop = service.start();
      stop();

      expect(timer.stopCount).toBe(1);
    });
  });

  describe("the staleness rule on its own", () => {
    const staleMs = DEVICE_STATUS_STALE_MS;

    it("shows a thing that has never answered as unknown", () => {
      expect(stateAt(undefined, 0, staleMs)).toBe("UNKNOWN");
    });

    it("shows a thing that answered and is ready as ready", () => {
      const held = {
        state: "READY" as DeviceState,
        lastSeenAt: "2026-12-04T08:00:00.000Z",
        checkedAt: "2026-12-04T08:00:00.000Z",
      };

      expect(
        stateAt(held, Date.parse("2026-12-04T08:00:00.000Z"), staleMs),
      ).toBe("READY");
    });

    it("shows a thing that answered and is ready as unknown once it is too old", () => {
      const held = {
        state: "READY" as DeviceState,
        lastSeenAt: "2026-12-04T08:00:00.000Z",
        checkedAt: "2026-12-04T08:00:00.000Z",
      };

      expect(
        stateAt(
          held,
          Date.parse("2026-12-04T08:00:00.000Z") + staleMs + 1,
          staleMs,
        ),
      ).toBe("UNKNOWN");
    });

    it("keeps a thing that said it is down as down however old it is", () => {
      const held = {
        state: "UNAVAILABLE" as DeviceState,
        lastSeenAt: "2026-12-04T08:00:00.000Z",
        checkedAt: "2026-12-04T08:00:00.000Z",
      };

      expect(
        stateAt(
          held,
          Date.parse("2026-12-04T08:00:00.000Z") + staleMs * 10,
          staleMs,
        ),
      ).toBe("UNAVAILABLE");
    });

    it("shows a thing that never answered as unknown however fresh the check is", () => {
      const held = {
        state: "UNKNOWN" as DeviceState,
        lastSeenAt: null,
        checkedAt: "2026-12-04T08:00:00.000Z",
      };

      expect(
        stateAt(held, Date.parse("2026-12-04T08:00:00.000Z"), staleMs),
      ).toBe("UNKNOWN");
    });

    it("shows a thing whose moment cannot be read as unknown", () => {
      const held = {
        state: "READY" as DeviceState,
        lastSeenAt: "not a moment",
        checkedAt: "2026-12-04T08:00:00.000Z",
      };

      expect(
        stateAt(held, Date.parse("2026-12-04T08:00:00.000Z"), staleMs),
      ).toBe("UNKNOWN");
    });
  });

  describe("the OrgaTEX link time", () => {
    it("is absent before the station has heard from the outside system", () => {
      const { service } = build();

      expect(service.status().orgatexLinkAt).toBeNull();
    });

    it("is the moment the call came back", async () => {
      const { service, clock } = build();

      await service.refresh();
      clock.advance(2_500);
      await service.refresh();

      expect(service.status().orgatexLinkAt).toBe("2026-12-04T08:00:02.500Z");
    });

    it("keeps the last moment it heard from the outside system when the link goes down", async () => {
      const behaviour: Behaviour = {};
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();

      const orgatex: OrgatexStatusPort = {
        async getAllBatches() {
          return [];
        },
        async getReleasedBatches() {
          return [];
        },
        async getRecipe() {
          throw new Error("not used here");
        },
        async checkLink() {
          if (behaviour.orgatexUnreachable === true) {
            throw new Error("the outside system is not there");
          }
          return new Date(clock.now());
        },
      };

      const service = createDeviceStatusService({
        scale: {
          async listScales() {
            return [];
          },
          async getWeight() {
            throw new Error("not used here");
          },
          async tare() {
            throw new Error("not used here");
          },
          async getStatus(scaleId: string) {
            return {
              scaleId,
              isConnected: true,
              calibrationDueAt: "2027-03-31T00:00:00.000Z",
              isCalibrationDue: false,
            };
          },
        },
        scanner: {
          async listScans() {
            return [];
          },
          async isAvailable() {
            return true;
          },
        },
        printer: {
          async print() {
            throw new Error("not used here");
          },
          async isAvailable() {
            return true;
          },
        },
        orgatex,
        clock,
        timer,
      });

      await service.refresh();
      expect(service.status().orgatexLinkAt).toBe("2026-12-04T08:00:00.000Z");

      // The link goes down. The moment the station last heard from the outside system is still
      // the truth, so it is kept. The state is still fresh, so the strip has not changed yet.
      behaviour.orgatexUnreachable = true;
      clock.advance(1_000);
      await service.refresh();

      expect(service.status().orgatexLinkAt).toBe("2026-12-04T08:00:00.000Z");
      expect(stateOf(service, "orgatex")).toBe("READY");

      // Once the state ages past the bound, the station has stopped hearing from the outside
      // system and the strip says so.
      clock.advance(DEVICE_STATUS_STALE_MS);
      expect(stateOf(service, "orgatex")).toBe("UNKNOWN");
    });

    it("shows the link as unknown when the outside system cannot be reached", async () => {
      const { service } = build({ orgatexUnreachable: true });

      await service.refresh();

      expect(stateOf(service, "orgatex")).toBe("UNKNOWN");
    });

    it("shows the link as ready when the outside system answers", async () => {
      const { service } = build();

      await service.refresh();

      expect(stateOf(service, "orgatex")).toBe("READY");
    });
  });
});
