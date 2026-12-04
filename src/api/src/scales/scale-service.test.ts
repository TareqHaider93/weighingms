import {
  AppError,
  createScaleProfile,
  WeightClassification,
} from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { ScalePort } from "./scale-port";
import { createScaleService } from "./scale-service";
import type { ScaleReading, ScaleSummary } from "./scale-types";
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

const SUMMARY: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

interface FakeOptions {
  reading?: ScaleReading;
  tareReading?: ScaleReading;
  tareFailure?: AppError;
  listFailure?: AppError;
}

function fakePort(options: FakeOptions = {}) {
  const tares: string[] = [];
  const port: ScalePort = {
    async listScales() {
      if (options.listFailure !== undefined) {
        throw options.listFailure;
      }
      return [SUMMARY];
    },
    async getWeight() {
      return options.reading ?? reading();
    },
    async tare(scaleId: string) {
      tares.push(scaleId);
      if (options.tareFailure !== undefined) {
        throw options.tareFailure;
      }
      const tareReading = options.tareReading ?? reading({ netMg: 0 });
      return { reading: tareReading, tareMg: tareReading.tareMg };
    },
    async getStatus(scaleId: string) {
      return {
        scaleId,
        isConnected: true,
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      };
    },
  };
  return { port, tares };
}

/** A stream that holds one reading and never polls, for the service tests that do not need one. */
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

describe("the scale service", () => {
  describe("listing the scales", () => {
    it("hands the caller the scales the device knows", async () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      expect(await service.listScales()).toEqual([SUMMARY]);
    });

    it("passes the device's failure on unchanged", async () => {
      const failure = new AppError("SCALE_UNAVAILABLE", "gone", {
        status: 503,
      });
      const { port } = fakePort({ listFailure: failure });
      const service = createScaleService({ scale: port, stream: stubStream() });

      await expect(service.listScales()).rejects.toBe(failure);
    });
  });

  describe("reading the latest weight", () => {
    it("classifies the reading against the caller's target", async () => {
      const { port } = fakePort({ reading: reading({ netMg: 94_000 }) });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.result?.classification).toBe(WeightClassification.ACCEPTABLE);
    });

    it("reports UNDER when the reading is below the band", async () => {
      const { port } = fakePort({ reading: reading({ netMg: 10_000 }) });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.result?.classification).toBe(WeightClassification.UNDER);
    });

    it("reports OVER when the reading is above the band", async () => {
      const { port } = fakePort({ reading: reading({ netMg: 200_000 }) });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.result?.classification).toBe(WeightClassification.OVER);
    });

    it("has no classification when the caller gave no target", async () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      const view = await service.getReading("precision");

      expect(view.result).toBeNull();
    });

    it("prefers the stream's own reading when it is the newer one", async () => {
      const held = reading({
        netMg: 50_000,
        readAt: "2026-12-04T08:00:05.000Z",
      });
      const { port } = fakePort({
        reading: reading({ netMg: 94_000, readAt: "2026-12-04T08:00:00.000Z" }),
      });
      const service = createScaleService({
        scale: port,
        stream: stubStream(held),
      });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.reading.netMg).toBe(50_000);
    });

    it("uses the device's answer when the stream holds nothing yet", async () => {
      const { port } = fakePort({
        reading: reading({ netMg: 94_000 }),
      });
      const service = createScaleService({
        scale: port,
        stream: stubStream(),
      });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.reading.netMg).toBe(94_000);
    });

    it("uses the device's answer when the held reading carries no readable time", async () => {
      const held = reading({
        netMg: 50_000,
        readAt: "not a time",
      });
      const { port } = fakePort({
        reading: reading({ netMg: 94_000, readAt: "2026-12-04T08:00:00.000Z" }),
      });
      const service = createScaleService({
        scale: port,
        stream: stubStream(held),
      });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.reading.netMg).toBe(94_000);
    });
  });

  describe("the re-tare command", () => {
    it("asks the device to tare the scale that was named", async () => {
      const { port, tares } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      await service.tare("precision");

      expect(tares).toEqual(["precision"]);
    });

    it("reports a zero reading after the tare", async () => {
      const { port } = fakePort({
        tareReading: reading({ grossMg: 94_000, netMg: 0, tareMg: 94_000 }),
      });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const outcome = await service.tare("precision", CONTEXT);

      expect(outcome.reading.netMg).toBe(0);
      expect(outcome.tareMg).toBe(94_000);
    });

    it("returns the result to UNDER after the tare", async () => {
      const { port } = fakePort({
        tareReading: reading({ grossMg: 94_000, netMg: 0, tareMg: 94_000 }),
      });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const outcome = await service.tare("precision", CONTEXT);

      expect(outcome.result?.classification).toBe(WeightClassification.UNDER);
    });

    it("has no classification when the caller gave no target", async () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      const outcome = await service.tare("precision");

      expect(outcome.result).toBeNull();
    });

    it("fails when the scale is unavailable, and changes nothing", async () => {
      const failure = new AppError("SCALE_UNAVAILABLE", "The scale is gone", {
        status: 503,
      });
      const { port } = fakePort({ tareFailure: failure });
      const service = createScaleService({ scale: port, stream: stubStream() });

      await expect(service.tare("precision", CONTEXT)).rejects.toBe(failure);
    });

    it("fails when the scale answers a tare with a non-zero reading", async () => {
      const { port } = fakePort({
        tareReading: reading({ grossMg: 94_000, netMg: 94_000, tareMg: 0 }),
      });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const error = await service
        .tare("precision", CONTEXT)
        .then(() => undefined)
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("SCALE_TARE_NOT_APPLIED");
      expect((error as AppError).status).toBe(502);
    });

    it("applies the tare after a settling reading has settled", async () => {
      // The device answered the tare with a reading that is still moving, but the net weight is
      // zero: the tare took effect, and the settling flag is the device's business (bolt 014).
      const { port } = fakePort({
        tareReading: reading({
          grossMg: 94_000,
          netMg: 0,
          tareMg: 94_000,
          isStable: false,
        }),
      });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const outcome = await service.tare("precision", CONTEXT);

      expect(outcome.reading.netMg).toBe(0);
      expect(outcome.reading.isStable).toBe(false);
      expect(outcome.result?.classification).toBe(WeightClassification.UNDER);
    });
  });

  describe("classifying a reading", () => {
    it("uses the kernel's classifier, so the station and the UI cannot disagree", () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      const result = service.classifyReading(
        reading({ netMg: 94_000 }),
        CONTEXT,
      );

      expect(result?.classification).toBe(WeightClassification.ACCEPTABLE);
      expect(result?.hints.isTargetAchieved).toBe(true);
    });

    it("has nothing to say about a reading with no target", () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      expect(service.classifyReading(reading(), undefined)).toBeNull();
    });

    it("has no verdict for a negative net weight, because the kernel cannot judge one", () => {
      const { port } = fakePort();
      const service = createScaleService({ scale: port, stream: stubStream() });

      // The shared kernel's quantity is zero or more by definition. A scale that weighs negative
      // after a tare is a real reading, but the station shows the number and leaves the verdict
      // empty rather than inventing one the kernel would refuse.
      const result = service.classifyReading(
        reading({ grossMg: 81_300, netMg: -12_700, tareMg: 94_000 }),
        CONTEXT,
      );

      expect(result).toBeNull();
    });

    it("still shows the number of a negative reading, even without a verdict", async () => {
      const { port } = fakePort({
        reading: reading({ grossMg: 81_300, netMg: -12_700, tareMg: 94_000 }),
      });
      const service = createScaleService({ scale: port, stream: stubStream() });

      const view = await service.getReading("precision", CONTEXT);

      expect(view.reading.netMg).toBe(-12_700);
      expect(view.result).toBeNull();
    });
  });
});
