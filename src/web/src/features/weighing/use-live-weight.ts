import { useCallback, useEffect, useState } from "react";

import {
  weightResultOf,
  type LiveWeightReader,
  type ScaleReadingBody,
  type WeightResult,
  type WeighingContext,
} from "../../api/live-weight";

/**
 * The live weight the screen shows.
 *
 * The hook keeps one reading and one verdict, and it does nothing else: it asks the reader for
 * the weight and hands the answer on. It never classifies, never compares and never decides.
 */
export interface LiveWeightReading {
  /** The reading as last read, or null before the first answer arrives. */
  readonly reading: ScaleReadingBody | null;
  /** The verdict of that reading, or null when there is none. */
  readonly result: WeightResult | null;
  /** Whether the scale is answering. It stops answering when the read fails. */
  readonly isAvailable: boolean;
  /** Whether the last read failed. */
  readonly isFailed: boolean;
}

export interface LiveWeightState extends LiveWeightReading {
  /** Reads the weight once, now, without waiting for the next reading. */
  readonly refresh: () => Promise<void>;
}

export interface UseLiveWeightOptions {
  /** The reader the weight comes from. */
  readonly reader: LiveWeightReader;
  /** The scale to watch, or null when there is nothing to watch yet. */
  readonly scaleId: string | null;
  /**
   * The weighing context the reading is classified against, or null when there is none.
   *
   * Without a context there is no target to weigh against, so nothing is watched: a weight on a
   * scale with no target says nothing about any component.
   */
  readonly context: WeighingContext | null;
  /** Whether the watch is running. It stops when there is nothing to watch. */
  readonly isActive?: boolean;
}

/**
 * Keeps the live weight fresh.
 *
 * The reader is injected, so the test decides exactly when the screen asks the station again: no
 * test ever waits for a reading, and none of them can be flaky because of how fast the machine
 * is.
 *
 * **A failed read does not clear the reading.** The station's own rule is that the number stays
 * on the screen for up to two seconds after the scale falls quiet and is then replaced by "scale
 * unavailable". The hook keeps the last good reading and marks the scale unavailable, and the
 * screen decides what to show. Clearing the number here would make the screen contradict the
 * station's two-second promise.
 */
export function useLiveWeight({
  reader,
  scaleId,
  context,
  isActive = true,
}: UseLiveWeightOptions): LiveWeightState {
  const [reading, setReading] = useState<LiveWeightReading>({
    reading: null,
    result: null,
    isAvailable: true,
    isFailed: false,
  });

  /** Reads the weight once, now. */
  const refresh = useCallback(async (): Promise<void> => {
    if (scaleId === null || context === null) {
      return;
    }
    try {
      const answer = await reader.read(scaleId, context);
      setReading({
        reading: answer,
        result: weightResultOf(answer),
        isAvailable: true,
        isFailed: false,
      });
    } catch {
      setReading((previous) => ({
        ...previous,
        isAvailable: false,
        isFailed: true,
      }));
    }
  }, [reader, scaleId, context]);

  useEffect(() => {
    if (!isActive || scaleId === null || context === null) {
      return;
    }

    let isRunning = true;

    const stop = reader.watch(
      scaleId,
      context,
      (answer) => {
        if (!isRunning) {
          return;
        }
        setReading({
          reading: answer,
          result: weightResultOf(answer),
          isAvailable: true,
          isFailed: false,
        });
      },
      () => {
        if (!isRunning) {
          return;
        }
        setReading((previous) => ({
          ...previous,
          isAvailable: false,
          isFailed: true,
        }));
      },
    );

    return () => {
      isRunning = false;
      stop();
    };
  }, [reader, scaleId, context, isActive]);

  return { ...reading, refresh };
}
