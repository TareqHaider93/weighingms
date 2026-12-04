import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import { createFakeApiClient, createFakeTimer } from "../test/fakes";
import { PRECISION_SCALE } from "../test/weighing-fixtures";
import {
  createPollingLiveWeightReader,
  createUnreachableLiveWeightReader,
  isWeightClassification,
  LIVE_WEIGHT_POLL_MS,
  weightPath,
  weightResultOf,
  weighingContextQuery,
  type ScaleReadingBody,
  type WeighingContext,
} from "./live-weight";

/**
 * The tests of the live-weight port.
 *
 * The port is the boundary the weighing panel depends on, so the tests are about the port's own
 * contract: what it asks the station for, what it makes of the answer, and what it does when the
 * station cannot be reached.
 */

/** The weighing context of Yellow RGB on the precision scale. */
const CONTEXT: WeighingContext = {
  targetMg: 94_000,
  toleranceMg: 500,
  scale: PRECISION_SCALE,
};

/** A reading of the given net weight, with the API's verdict attached. */
function readingOf(netMg: number): ScaleReadingBody {
  return {
    scaleId: PRECISION_SCALE.scaleId,
    grossMg: netMg + 214_000,
    netMg,
    tareMg: 214_000,
    isStable: true,
    readAt: "2026-08-04T07:42:00.000Z",
    lagMs: 12,
    classification: WeightClassification.UNDER,
    hints: { isTargetAchieved: false, isApproaching: false },
    surplus: null,
  };
}

describe("the weighing context's query", () => {
  it("carries the API's own names for the target and the scale", () => {
    const query = weighingContextQuery(CONTEXT);

    expect(query).toContain("target=94000");
    expect(query).toContain("tolerance=500");
    expect(query).toContain("capacity=3000000");
    expect(query).toContain("resolution=100");
    expect(query).toContain("displayDecimals=4");
  });

  it("puts the context in the weight route's query string", () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);

    expect(path).toBe(
      `/scales/precision/weight?target=94000&tolerance=500&capacity=3000000&resolution=100&displayDecimals=4`,
    );
  });

  it("escapes a scale id that needs it", () => {
    const path = weightPath("scale/1", CONTEXT);

    expect(path.startsWith("/scales/scale%2F1/weight?")).toBe(true);
  });
});

describe("the reading's verdict", () => {
  it("reads the API's own verdict off a reading", () => {
    const result = weightResultOf(readingOf(93_600));

    expect(result?.classification).toBe(WeightClassification.UNDER);
    expect(result?.hints.isApproaching).toBe(false);
    expect(result?.surplus).toBeNull();
  });

  it("has no verdict when the API sent none", () => {
    const withoutVerdict: ScaleReadingBody = {
      scaleId: PRECISION_SCALE.scaleId,
      grossMg: 307_600,
      netMg: 93_600,
      tareMg: 214_000,
      isStable: true,
      readAt: "2026-08-04T07:42:00.000Z",
      lagMs: 12,
    };

    expect(weightResultOf(withoutVerdict)).toBeNull();
  });

  it("has no verdict when the API sent a classification but no hints", () => {
    const withoutHints: ScaleReadingBody = {
      scaleId: PRECISION_SCALE.scaleId,
      grossMg: 307_600,
      netMg: 93_600,
      tareMg: 214_000,
      isStable: true,
      readAt: "2026-08-04T07:42:00.000Z",
      lagMs: 12,
      classification: WeightClassification.UNDER,
    };

    expect(weightResultOf(withoutHints)).toBeNull();
  });

  it("does not trust a verdict the UI does not know", () => {
    const strange = {
      ...readingOf(93_600),
      classification: "NEARLY_THERE",
    } as unknown as ScaleReadingBody;

    expect(weightResultOf(strange)).toBeNull();
  });

  it("knows the three verdicts apart from anything else", () => {
    expect(isWeightClassification(WeightClassification.UNDER)).toBe(true);
    expect(isWeightClassification(WeightClassification.ACCEPTABLE)).toBe(true);
    expect(isWeightClassification(WeightClassification.OVER)).toBe(true);
    expect(isWeightClassification("NEARLY_THERE")).toBe(false);
    expect(isWeightClassification(null)).toBe(false);
    expect(isWeightClassification(undefined)).toBe(false);
  });

  it("keeps the surplus the API reported", () => {
    const over = {
      ...readingOf(100_000),
      classification: WeightClassification.OVER,
      surplus: { amountMg: 6_000, percentOfTarget: 6.38 },
    };

    expect(weightResultOf(over)?.surplus).toEqual({
      amountMg: 6_000,
      percentOfTarget: 6.38,
    });
  });
});

describe("the polled reader", () => {
  it("asks the station for the weight at the weight route", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      { path, method: "GET", body: readingOf(93_600) },
    ]);

    const reader = createPollingLiveWeightReader({ client });

    const reading = await reader.read(PRECISION_SCALE.scaleId, CONTEXT);

    expect(reading.netMg).toBe(93_600);
    expect(client.calls[0]?.path).toBe(path);
  });

  it("says it cannot watch the stream, because the browser cannot carry the token", () => {
    const client = createFakeApiClient([]);
    const reader = createPollingLiveWeightReader({ client });

    expect(reader.isSupported).toBe(false);
  });

  it("hands each reading to the callback as it polls", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      { path, method: "GET", body: readingOf(93_600) },
    ]);
    const timer = createFakeTimer();
    const reader = createPollingLiveWeightReader({ client, timer });
    const onReading = vi.fn();

    reader.watch(PRECISION_SCALE.scaleId, CONTEXT, onReading, vi.fn());
    await vi.waitFor(() => {
      expect(onReading).toHaveBeenCalledTimes(1);
    });

    timer.tick();
    await vi.waitFor(() => {
      expect(onReading).toHaveBeenCalledTimes(2);
    });
  });

  it("polls inside the display bound of 200 ms", () => {
    expect(LIVE_WEIGHT_POLL_MS).toBeLessThanOrEqual(200);
  });

  it("stops polling when the watch is stopped", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      { path, method: "GET", body: readingOf(93_600) },
    ]);
    const timer = createFakeTimer();
    const reader = createPollingLiveWeightReader({ client, timer });
    const onReading = vi.fn();

    const stop = reader.watch(
      PRECISION_SCALE.scaleId,
      CONTEXT,
      onReading,
      vi.fn(),
    );
    stop();
    timer.tick();

    expect(timer.isRunning).toBe(false);
  });

  it("reports a failure to the caller rather than pretending the scale is fine", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      {
        path,
        method: "GET",
        status: 503,
        error: { code: "SCALE_UNAVAILABLE", message: "no answer" },
      },
    ]);
    const timer = createFakeTimer();
    const reader = createPollingLiveWeightReader({ client, timer });
    const onError = vi.fn();

    reader.watch(PRECISION_SCALE.scaleId, CONTEXT, vi.fn(), onError);

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  it("says nothing when a poll fails after the watch was stopped", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      {
        path,
        method: "GET",
        status: 503,
        error: { code: "SCALE_UNAVAILABLE", message: "no answer" },
      },
    ]);
    const timer = createFakeTimer();
    const reader = createPollingLiveWeightReader({ client, timer });
    const onError = vi.fn();
    const onReading = vi.fn();

    const stop = reader.watch(
      PRECISION_SCALE.scaleId,
      CONTEXT,
      onReading,
      onError,
    );
    stop();

    await vi.waitFor(() => {
      expect(client.countOf(path)).toBe(1);
    });

    // The watch is over, so the answer that arrives late is not reported to nobody.
    expect(onError).not.toHaveBeenCalled();
    expect(onReading).not.toHaveBeenCalled();
  });

  it("polls on a real timer when the test does not inject one", async () => {
    const path = weightPath(PRECISION_SCALE.scaleId, CONTEXT);
    const client = createFakeApiClient([
      { path, method: "GET", body: readingOf(93_600) },
    ]);

    // The default timer is the production one: a real interval that is stopped again.
    const reader = createPollingLiveWeightReader({ client });
    const onReading = vi.fn();

    const stop = reader.watch(
      PRECISION_SCALE.scaleId,
      CONTEXT,
      onReading,
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(onReading).toHaveBeenCalledTimes(1);
    });

    stop();
  });
});

describe("the unreachable reader", () => {
  it("fails a read with the station's own unreachable error", async () => {
    const reader = createUnreachableLiveWeightReader("no answer");

    await expect(
      reader.read(PRECISION_SCALE.scaleId, CONTEXT),
    ).rejects.toMatchObject({
      code: "STATION_UNREACHABLE",
      isUnreachable: true,
    });
  });

  it("reports the failure to a watcher as well", () => {
    const reader = createUnreachableLiveWeightReader("no answer");
    const onError = vi.fn();

    reader.watch(PRECISION_SCALE.scaleId, CONTEXT, vi.fn(), onError);

    expect(onError).toHaveBeenCalledTimes(1);
  });
});
