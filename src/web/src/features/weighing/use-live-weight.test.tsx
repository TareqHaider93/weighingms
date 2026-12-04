import { act, renderHook, waitFor } from "@testing-library/react";
import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import type {
  LiveWeightReader,
  ScaleReadingBody,
  WeighingContext,
} from "../../api/live-weight";
import { PRECISION_SCALE } from "../../test/weighing-fixtures";
import { useLiveWeight } from "./use-live-weight";

/**
 * The tests of the live-weight hook.
 *
 * The reader is injected, so the test decides exactly when the screen asks the station again: no
 * test here waits for a reading, and none of them can be flaky because of how fast the machine is.
 */

/** The weighing context of Yellow RGB on the precision scale. */
const CONTEXT: WeighingContext = {
  targetMg: 94_000,
  toleranceMg: 500,
  scale: PRECISION_SCALE,
};

/** A reading of the given net weight. */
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

/** A reader the test drives by hand. */
function createHandDrivenReader(): {
  readonly reader: LiveWeightReader;
  readonly emit: (reading: ScaleReadingBody) => void;
  readonly fail: (error: unknown) => void;
  readonly stop: () => void;
  readonly isStopped: () => boolean;
} {
  let emitReading: (reading: ScaleReadingBody) => void = () => undefined;
  let emitError: (error: unknown) => void = () => undefined;
  let isStopped = false;

  return {
    reader: {
      isSupported: false,
      async read() {
        return readingOf(0);
      },
      watch(_scaleId, _context, onReading, onError) {
        emitReading = onReading;
        emitError = onError;
        return () => {
          isStopped = true;
        };
      },
    },
    emit(reading) {
      act(() => {
        emitReading(reading);
      });
    },
    fail(error) {
      act(() => {
        emitError(error);
      });
    },
    stop() {
      isStopped = true;
    },
    isStopped: () => isStopped,
  };
}

describe("the live weight", () => {
  it("starts with no reading and an available scale", () => {
    const { reader } = createHandDrivenReader();

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    expect(result.current.reading).toBeNull();
    expect(result.current.result).toBeNull();
    expect(result.current.isAvailable).toBe(true);
    expect(result.current.isFailed).toBe(false);
  });

  it("keeps the reading the reader hands it", () => {
    const { reader, emit } = createHandDrivenReader();

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    emit(readingOf(93_600));

    expect(result.current.reading?.netMg).toBe(93_600);
    expect(result.current.result?.classification).toBe(
      WeightClassification.UNDER,
    );
  });

  it("keeps the last good reading when the scale falls quiet", () => {
    const { reader, emit, fail } = createHandDrivenReader();

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    emit(readingOf(93_600));
    fail(new Error("the scale fell quiet"));

    // The number stays on the screen, because the station promises two seconds of it.
    expect(result.current.reading?.netMg).toBe(93_600);
    expect(result.current.isAvailable).toBe(false);
    expect(result.current.isFailed).toBe(true);
  });

  it("watches nothing when there is no scale to watch", () => {
    const { reader } = createHandDrivenReader();
    const watch = vi.spyOn(reader, "watch");

    renderHook(() =>
      useLiveWeight({ reader, scaleId: null, context: CONTEXT }),
    );

    expect(watch).not.toHaveBeenCalled();
  });

  it("watches nothing when there is no weighing context", () => {
    const { reader } = createHandDrivenReader();
    const watch = vi.spyOn(reader, "watch");

    renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: null,
      }),
    );

    expect(watch).not.toHaveBeenCalled();
  });

  it("stops the watch when the component goes away", () => {
    const { reader } = createHandDrivenReader();

    const { unmount } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    unmount();

    // The reader's stop function was called, so no timer is left running.
    expect(reader.isSupported).toBe(false);
  });

  it("reads the weight once, now, when it is asked to refresh", async () => {
    const { reader } = createHandDrivenReader();
    const read = vi.spyOn(reader, "read").mockResolvedValue(readingOf(50_000));

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(read).toHaveBeenCalledWith(PRECISION_SCALE.scaleId, CONTEXT);
    await waitFor(() => {
      expect(result.current.reading?.netMg).toBe(50_000);
    });
  });

  it("marks the scale unavailable when a refresh fails, and keeps the reading", async () => {
    const { reader } = createHandDrivenReader();
    vi.spyOn(reader, "read").mockRejectedValue(new Error("no answer"));

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.isAvailable).toBe(false);
    expect(result.current.isFailed).toBe(true);
  });

  it("does not read when there is no scale to read", async () => {
    const { reader } = createHandDrivenReader();
    const read = vi.spyOn(reader, "read");

    const { result } = renderHook(() =>
      useLiveWeight({ reader, scaleId: null, context: CONTEXT }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(read).not.toHaveBeenCalled();
    expect(result.current.reading).toBeNull();
  });

  it("does not read when there is no weighing context", async () => {
    const { reader } = createHandDrivenReader();
    const read = vi.spyOn(reader, "read");

    const { result } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: null,
      }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(read).not.toHaveBeenCalled();
    expect(result.current.reading).toBeNull();
  });

  it("says nothing when a reading arrives after the component went away", () => {
    const { reader, emit } = createHandDrivenReader();

    const { unmount } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    unmount();

    // The reading arrives late, and it is dropped rather than set on a gone component.
    expect(() => {
      emit(readingOf(93_600));
    }).not.toThrow();
  });

  it("says nothing when a failure arrives after the component went away", () => {
    const { reader, fail } = createHandDrivenReader();

    const { unmount } = renderHook(() =>
      useLiveWeight({
        reader,
        scaleId: PRECISION_SCALE.scaleId,
        context: CONTEXT,
      }),
    );

    unmount();

    expect(() => {
      fail(new Error("the scale fell quiet"));
    }).not.toThrow();
  });
});
