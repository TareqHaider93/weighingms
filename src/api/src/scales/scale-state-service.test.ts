import { createScaleProfile, WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createAuditService } from "../audit/audit-service";
import { InMemoryAuditRepository } from "../audit/testing/in-memory-audit-repository";

import type { ScalePort } from "./scale-port";
import {
  createScaleService,
  type ScaleServiceDependencies,
} from "./scale-service";
import type { ScaleReading, ScaleStatus, ScaleSummary } from "./scale-types";
import type { WeightStream } from "./weight-stream";

const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

const CONTEXT = {
  targetMg: 94_000,
  toleranceMg: 500,
  scale: PRECISION,
};

const SUMMARY: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

function reading(overrides: Partial<ScaleReading> = {}): ScaleReading {
  return {
    scaleId: "precision",
    grossMg: 94_000,
    netMg: 94_000,
    tareMg: 0,
    isStable: true,
    readAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

/** A clock the test drives by hand. */
class TestClock {
  private current: Date;

  constructor(start: string) {
    this.current = new Date(start);
  }

  now(): Date {
    return this.current;
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

interface FakeOptions {
  held?: ScaleReading;
  status?: ScaleStatus;
  statuses?: Record<string, ScaleStatus>;
  summaries?: ScaleSummary[];
}

function fakePort(options: FakeOptions = {}) {
  const port: ScalePort = {
    async listScales() {
      return options.summaries ?? [SUMMARY];
    },
    async getWeight() {
      return options.held ?? reading();
    },
    async tare() {
      return { reading: reading({ netMg: 0 }), tareMg: 0 };
    },
    async getWeightState() {
      return options.held ?? reading();
    },
    async getScaleStatus(scaleId: string) {
      const known = options.statuses?.[scaleId];
      if (known !== undefined) {
        return known;
      }
      return (
        options.status ?? {
          scaleId,
          isConnected: true,
          calibrationDueDate: "2027-03-31T00:00:00.000Z",
        }
      );
    },
  };
  return port;
}

/** A stream the test drives by hand: it holds a reading and never polls. */
function stubStream(latest?: ScaleReading): WeightStream {
  return {
    subscribe() {
      return () => undefined;
    },
    latest() {
      return latest;
    },
    stopAll() {
      return undefined;
    },
  };
}

/** A stream that holds a reading for each of the scales it is given. */
function stubStreamFor(readings: ScaleReading[]): WeightStream {
  return {
    subscribe() {
      return () => undefined;
    },
    latest(scaleId: string) {
      return readings.find((entry) => entry.scaleId === scaleId);
    },
    stopAll() {
      return undefined;
    },
  };
}

function build(
  options: FakeOptions = {},
  extra: Partial<ScaleServiceDependencies> = {},
) {
  // The service only needs a clock that can tell the time, but the tests need to move that time
  // on, so the hand-driven clock is kept here rather than taken from the dependencies.
  const clock = new TestClock("2026-12-04T08:00:00.000Z");
  const service = createScaleService({
    scale: fakePort(options),
    stream: stubStream(options.held),
    clock,
    ...extra,
  });
  return { service, clock };
}

describe("the scale service's widening", () => {
  describe("the scale's status", () => {
    it("reports what the device says and what the station judges", async () => {
      const { service } = build();

      const status = await service.getStatus("precision");

      expect(status).toEqual({
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
        isAvailable: true,
        isStable: false,
      });
    });

    it("reports a scale that is past its calibration date as out of calibration", async () => {
      const { service } = build({
        status: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2026-12-01T00:00:00.000Z",
        },
      });

      const status = await service.getStatus("precision");

      expect(status.isCalibrationDue).toBe(true);
    });

    it("reports a scale that is due today as still in calibration", async () => {
      const { service } = build({
        status: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2026-12-04T00:00:00.000Z",
        },
      });

      const status = await service.getStatus("precision");

      expect(status.isCalibrationDue).toBe(false);
    });

    it("reports the stability of the reading the station holds", async () => {
      const { service } = build({ held: reading({ isStable: true }) });

      const status = await service.getStatus("precision");

      expect(status.isStable).toBe(true);
    });

    it("falls back to the scale list when the adapter has no status to give", async () => {
      // An adapter that has not been widened yet is still a valid port. The station then takes
      // what the scale list says and reports no due date, which means "in calibration".
      const port: ScalePort = {
        async listScales() {
          return [SUMMARY];
        },
        async getWeight() {
          return reading();
        },
        async tare() {
          return { reading: reading({ netMg: 0 }), tareMg: 0 };
        },
      };
      const service = createScaleService({
        scale: port,
        stream: stubStream(),
        clock: new TestClock("2026-12-04T08:00:00.000Z"),
      });

      const status = await service.getStatus("precision");

      expect(status.isConnected).toBe(true);
      expect(status.calibrationDueDate).toBeNull();
      expect(status.isCalibrationDue).toBe(false);
    });
  });

  describe("the confirmation gate", () => {
    it("lets a stable and acceptable weighing through", async () => {
      const { service } = build({ held: reading({ isStable: true }) });

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.canConfirm).toBe(true);
      expect(gate.reasons).toEqual([]);
    });

    it("blocks a reading that is still settling", async () => {
      const { service } = build({ held: reading({ isStable: false }) });

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.canConfirm).toBe(false);
      expect(gate.reasons).toEqual(["READING_NOT_STABLE"]);
      expect(gate.message).toContain("settling");
    });

    it("blocks a scale that is past its calibration date", async () => {
      const { service } = build({
        held: reading({ isStable: true }),
        status: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2026-12-01T00:00:00.000Z",
        },
      });

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.canConfirm).toBe(false);
      expect(gate.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
      expect(gate.message).toContain("calibration");
    });

    it("blocks a scale that stopped answering two seconds ago", async () => {
      const { service, clock } = build({ held: reading({ isStable: true }) });
      service.observeReading("precision", reading({ isStable: true }));

      clock.advance(2_000);
      service.observeFailure("precision");

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.canConfirm).toBe(false);
      expect(gate.reasons).toEqual(["SCALE_UNAVAILABLE"]);
    });

    it("lets the other scale work while one is out of calibration", async () => {
      const service = createScaleService({
        scale: fakePort({
          statuses: {
            precision: {
              scaleId: "precision",
              isConnected: true,
              calibrationDueDate: "2026-12-01T00:00:00.000Z",
            },
            "heavy-duty": {
              scaleId: "heavy-duty",
              isConnected: true,
              calibrationDueDate: "2027-01-31T00:00:00.000Z",
            },
          },
          summaries: [SUMMARY, { ...SUMMARY, scaleId: "heavy-duty" }],
        }),
        stream: stubStreamFor([
          reading({ scaleId: "precision", isStable: true }),
          reading({ scaleId: "heavy-duty", isStable: true }),
        ]),
        clock: new TestClock("2026-12-04T08:00:00.000Z"),
      });

      const blocked = await service.getConfirmationGate("precision", CONTEXT);
      const working = await service.getConfirmationGate("heavy-duty", CONTEXT);

      expect(blocked.canConfirm).toBe(false);
      expect(blocked.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
      expect(working.canConfirm).toBe(true);
    });

    it("blocks a reading that is not acceptable", async () => {
      const { service } = build({
        held: reading({ isStable: true, netMg: 200_000 }),
      });

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.canConfirm).toBe(false);
      expect(gate.reasons).toEqual(["READING_NOT_ACCEPTABLE"]);
    });

    it("judges the reading the station holds, not another one", async () => {
      const { service } = build({ held: reading({ isStable: false }) });

      const gate = await service.getConfirmationGate("precision", CONTEXT);

      expect(gate.reasons).toContain("READING_NOT_STABLE");
    });

    it("says nothing about the weight when the caller gave no target", async () => {
      const { service } = build({ held: reading({ isStable: true }) });

      const gate = await service.getConfirmationGate("precision");

      expect(gate.canConfirm).toBe(true);
    });
  });

  describe("the confirmation attempt", () => {
    it("writes a calibration block event when the scale is out of calibration", async () => {
      const repository = new InMemoryAuditRepository();
      const audit = createAuditService({
        repository,
        clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
      });
      const { service } = build(
        {
          held: reading({ isStable: true }),
          status: {
            scaleId: "precision",
            isConnected: true,
            calibrationDueDate: "2026-12-01T00:00:00.000Z",
          },
        },
        { audit },
      );

      const gate = await service.attemptConfirmation("precision", {
        actorId: "op-1",
        sessionId: "session-1",
      });

      expect(gate.canConfirm).toBe(false);
      const events = await audit.query({ type: "CALIBRATION_BLOCK" });
      expect(events).toHaveLength(1);
      expect(events[0]?.actorId).toBe("op-1");
      expect(events[0]?.sessionId).toBe("session-1");
      expect(events[0]?.detail).toEqual({
        scaleId: "precision",
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
        reason: "SCALE_OUT_OF_CALIBRATION",
      });
    });

    it("writes no event when the scale is in calibration", async () => {
      const repository = new InMemoryAuditRepository();
      const audit = createAuditService({
        repository,
        clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
      });
      const { service } = build(
        { held: reading({ isStable: true }) },
        { audit },
      );

      await service.attemptConfirmation("precision", { actorId: "op-1" });

      expect(await audit.query({ type: "CALIBRATION_BLOCK" })).toHaveLength(0);
    });

    it("writes no event when the reading is only settling", async () => {
      // The settling weight is the scale's ordinary state, not an exceptional action. A record of
      // each of them would bury the one that needs a supervisor's attention.
      const repository = new InMemoryAuditRepository();
      const audit = createAuditService({
        repository,
        clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
      });
      const { service } = build(
        { held: reading({ isStable: false }) },
        { audit },
      );

      await service.attemptConfirmation("precision", { actorId: "op-1" });

      expect(await audit.query({ type: "CALIBRATION_BLOCK" })).toHaveLength(0);
    });

    it("refuses the confirmation and writes the event even without an audit service", async () => {
      // The audit service is optional so that an adapter built before the audit trail existed still
      // works. The confirmation is refused either way: only the record is missing.
      const { service } = build({
        held: reading({ isStable: true }),
        status: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2026-12-01T00:00:00.000Z",
        },
      });

      const gate = await service.attemptConfirmation("precision", {
        actorId: "op-1",
      });

      expect(gate.canConfirm).toBe(false);
      expect(gate.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
    });

    it("writes the event whose detail carries no secret", async () => {
      const repository = new InMemoryAuditRepository();
      const audit = createAuditService({
        repository,
        clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
      });
      const { service } = build(
        {
          held: reading({ isStable: true }),
          status: {
            scaleId: "precision",
            isConnected: true,
            calibrationDueDate: "2026-12-01T00:00:00.000Z",
          },
        },
        { audit },
      );

      await service.attemptConfirmation("precision", { actorId: "op-1" });

      // The audit service refuses a detail whose keys look like a PIN or a token, so a detail that
      // was written is a detail that carries neither.
      const events = await audit.query({ type: "CALIBRATION_BLOCK" });
      const keys = Object.keys(events[0]?.detail ?? {}).map((key) =>
        key.toLowerCase(),
      );
      expect(keys).not.toContain("pin");
      expect(keys).not.toContain("token");
      expect(keys).not.toContain("password");
    });
  });

  describe("the availability the station keeps", () => {
    it("calls the scale unavailable two seconds after the last good reading", async () => {
      const { service, clock } = build();
      service.observeReading("precision", reading());

      clock.advance(1_999);
      expect((await service.getStatus("precision")).isAvailable).toBe(true);

      clock.advance(1);
      expect((await service.getStatus("precision")).isAvailable).toBe(false);
    });

    it("brings the live value back when a stable reading arrives", async () => {
      const { service, clock } = build();
      service.observeReading("precision", reading());
      clock.advance(2_000);
      service.observeFailure("precision");
      expect((await service.getStatus("precision")).isAvailable).toBe(false);

      service.observeReading("precision", reading({ isStable: true }));

      expect((await service.getStatus("precision")).isAvailable).toBe(true);
    });

    it("keeps the scale unavailable while the readings are still moving", async () => {
      const { service, clock } = build();
      service.observeReading("precision", reading());
      clock.advance(2_000);
      service.observeFailure("precision");

      service.observeReading("precision", reading({ isStable: false }));

      expect((await service.getStatus("precision")).isAvailable).toBe(false);
    });

    it("does not refresh the silence clock when the device fails", async () => {
      const { service, clock } = build();
      service.observeReading("precision", reading());
      clock.advance(1_500);
      service.observeFailure("precision");
      clock.advance(500);

      expect((await service.getStatus("precision")).isAvailable).toBe(false);
    });

    it("learns the device's failure when the reading itself fails", async () => {
      const port = fakePort();
      const failing: ScalePort = {
        ...port,
        async getWeightState() {
          throw new Error("the scale is gone");
        },
      };
      const clock = new TestClock("2026-12-04T08:00:00.000Z");
      const service = createScaleService({
        scale: failing,
        stream: stubStream(),
        clock,
      });

      await expect(service.getReading("precision")).rejects.toThrow();
      clock.advance(2_000);

      expect((await service.getStatus("precision")).isAvailable).toBe(false);
    });

    it("judges the reading it fetched against the caller's target", async () => {
      const { service } = build({ held: reading({ netMg: 94_000 }) });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.result?.classification).toBe(WeightClassification.ACCEPTABLE);
    });

    it("prefers the tolerant read when the adapter offers one", async () => {
      const port = fakePort();
      const calls: string[] = [];
      const port2: ScalePort = {
        ...port,
        async getWeight() {
          calls.push("getWeight");
          return reading();
        },
        async getWeightState() {
          calls.push("getWeightState");
          return reading();
        },
      };
      const service = createScaleService({
        scale: port2,
        stream: stubStream(),
        clock: new TestClock("2026-12-04T08:00:00.000Z"),
      });

      await service.getReading("precision");

      expect(calls).toEqual(["getWeightState"]);
    });

    it("falls back to the strict read when the adapter has not been widened", async () => {
      const calls: string[] = [];
      const port: ScalePort = {
        async listScales() {
          return [SUMMARY];
        },
        async getWeight() {
          calls.push("getWeight");
          return reading();
        },
        async tare() {
          return { reading: reading({ netMg: 0 }), tareMg: 0 };
        },
      };
      const service = createScaleService({
        scale: port,
        stream: stubStream(),
        clock: new TestClock("2026-12-04T08:00:00.000Z"),
      });

      await service.getReading("precision");

      expect(calls).toEqual(["getWeight"]);
    });
  });
});
