import { WeightClassification } from "@weighingms/shared";

import { ApiError } from "./api-client";

/**
 * The live weight, as the station's scale routes report it.
 *
 * The types mirror `GET /scales/:scaleId/stream` and `GET /scales/:scaleId/weight` exactly. The
 * UI reads the **numbers and the flags** and never re-derives them: the classification, the hints
 * and the surplus that come with a reading are the API's own verdict, and the UI shows them.
 *
 * The `classification`, `hints` and `surplus` are optional because the API leaves them out when the
 * request carried no weighing context, and because a reading with a negative net weight is
 * deliberately left unclassified. A reading without a verdict is not a reading without a weight.
 *
 * **The verdict is the shared kernel's own enum, not a string of its own.** The wire carries the
 * enum's values, so the two agree by construction and the UI cannot show a fourth state the
 * station does not have.
 */
export { WeightClassification };

/** The advisory flags. Neither can change the three-state verdict. */
export interface WeightHints {
  readonly isTargetAchieved: boolean;
  readonly isApproaching: boolean;
}

/** How much material was poured past the target. Only meaningful when the verdict is OVER. */
export interface Surplus {
  readonly amountMg: number;
  readonly percentOfTarget: number;
}

/** The kernel's whole answer about one reading. */
export interface WeightResult {
  readonly classification: WeightClassification;
  readonly hints: WeightHints;
  readonly surplus: Surplus | null;
}

/** One reading of a scale: what is on it, what is left after the tare, and whether it settled. */
export interface ScaleReading {
  readonly scaleId: string;
  /** What is on the scale, in whole milligrams. */
  readonly grossMg: number;
  /** The gross weight minus the tare, in whole milligrams. */
  readonly netMg: number;
  /** The tare in force when the reading was taken, in whole milligrams. */
  readonly tareMg: number;
  /** False while the weight is still moving. The device decides this; the station never guesses it. */
  readonly isStable: boolean;
  /** When the reading was taken, as an ISO timestamp. */
  readonly readAt: string;
}

/**
 * One reading as the browser receives it.
 *
 * The verdict is present when the request carried a weighing context, and absent otherwise. The
 * UI shows the API's verdict when it is there and asks the shared kernel only when it is not.
 */
export interface ScaleReadingBody extends ScaleReading {
  readonly lagMs: number;
  readonly classification?: WeightClassification;
  readonly hints?: WeightHints;
  readonly surplus?: Surplus | null;
}

/** The scales the station may work with, as `GET /scales` reports them. */
export interface ScaleSummary {
  readonly scaleId: string;
  readonly name: string;
  /** What the scale can hold, in whole milligrams. */
  readonly capacityMg: number;
  /** The smallest step the scale can show, in whole milligrams. */
  readonly resolutionMg: number;
  /** Decimals of a kilogram the scale's display shows. */
  readonly displayDecimals: number;
  /** Whether the device says it is plugged in. */
  readonly isConnected: boolean;
}

/** The whole scale list, in one read. */
export interface ScaleListBody {
  readonly scales: readonly ScaleSummary[];
}

/**
 * The live-weight port.
 *
 * The weighing panel depends on this and never on a route. The port exists because the API's
 * stream route is behind the session guard and the browser's `EventSource` cannot carry the
 * bearer token: a reader that used `EventSource` would be refused with a 401 on every connection.
 * A later bolt that widens the API's stream boundary supplies a different reader in one factory,
 * and neither the panel nor its tests change.
 */
export interface LiveWeightReader {
  /**
   * Reads the scale's current weight, classified against the given target.
   *
   * The target and the tolerance are the weighing context the API classifies against, so the
   * verdict that comes back is the server's own. A reader that cannot reach the station throws an
   * `ApiError`, and the panel shows the station's own words for the failure.
   */
  read: (
    scaleId: string,
    context: WeighingContext,
  ) => Promise<ScaleReadingBody>;
  /**
   * Watches the scale and calls back with each reading as it arrives.
   *
   * The returned function stops the watch. A reader that cannot watch (because the stream is not
   * reachable with the session token) reports that through `isSupported`, so the panel falls back
   * to polling rather than pretending to be live.
   */
  watch: (
    scaleId: string,
    context: WeighingContext,
    onReading: (reading: ScaleReadingBody) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  /** Whether this reader can watch the stream. */
  readonly isSupported: boolean;
}

/** What the station needs in order to classify a reading. */
export interface WeighingContext {
  /** What must be weighed, in whole milligrams. */
  readonly targetMg: number;
  /** The permitted deviation, in whole milligrams. */
  readonly toleranceMg: number;
  /** The scale the reading is taken on, so the classifier knows its resolution. */
  readonly scale: ScaleSummary;
}

/**
 * The query the scale routes read the weighing context from.
 *
 * The GET routes carry their target in the query string, because the browser's `EventSource`
 * cannot send a body. The names are the API's own: `target`, `tolerance`, `capacity`,
 * `resolution` and `displayDecimals`.
 */
export function weighingContextQuery(context: WeighingContext): string {
  const parts = [
    `target=${String(context.targetMg)}`,
    `tolerance=${String(context.toleranceMg)}`,
    `capacity=${String(context.scale.capacityMg)}`,
    `resolution=${String(context.scale.resolutionMg)}`,
    `displayDecimals=${String(context.scale.displayDecimals)}`,
  ];
  return parts.join("&");
}

/** The path of one scale's weight route, with the weighing context in the query. */
export function weightPath(scaleId: string, context: WeighingContext): string {
  return `/scales/${encodeURIComponent(scaleId)}/weight?${weighingContextQuery(context)}`;
}

/**
 * Whether a value is one of the three states.
 *
 * The verdict comes off the wire, so it is checked before it is used: a verdict the UI does not
 * recognise is treated as no verdict at all, and the shared kernel is asked instead.
 */
export function isWeightClassification(
  value: unknown,
): value is WeightClassification {
  return (
    value === WeightClassification.UNDER ||
    value === WeightClassification.ACCEPTABLE ||
    value === WeightClassification.OVER
  );
}

/**
 * Reads the verdict off a reading body.
 *
 * The hints are only read together with the verdict: a reading that carries a classification but
 * no hints is a reading with no complete verdict, and the kernel is asked for the whole thing so
 * the two halves never come from different places.
 */
export function weightResultOf(body: ScaleReadingBody): WeightResult | null {
  if (!isWeightClassification(body.classification)) {
    return null;
  }
  const hints = body.hints;
  if (hints === undefined) {
    return null;
  }
  return {
    classification: body.classification,
    hints: {
      isTargetAchieved: hints.isTargetAchieved === true,
      isApproaching: hints.isApproaching === true,
    },
    surplus:
      body.surplus === undefined || body.surplus === null
        ? null
        : {
            amountMg: body.surplus.amountMg,
            percentOfTarget: body.surplus.percentOfTarget,
          },
  };
}

/**
 * The reader that polls the weight route.
 *
 * This is the default reader because the polled route carries the bearer token in a normal header
 * and the stream route cannot. The reading it returns is the same classified reading the stream
 * would push, so the panel's behaviour is identical; only the push's immediacy is lost.
 */
export interface PollingLiveWeightReaderOptions {
  /** The client the reader calls. */
  readonly client: {
    get: <T>(path: string) => Promise<T>;
  };
  /** How often the reader asks for the weight, in milliseconds. */
  readonly pollIntervalMs?: number;
  /** The timer the poll runs on. It is injected so a test can drive the polls by hand. */
  readonly timer?: {
    start: (callback: () => void, intervalMs: number) => unknown;
    stop: (handle: unknown) => void;
  };
  /** How long the reader waits between polls by default. */
  readonly defaultPollIntervalMs?: number;
}

/**
 * How often the polled reader asks for the weight.
 *
 * The API's own stream polls the device every 50 ms and NFR-01 puts the display bound at 200 ms.
 * The polled reader asks the API every 100 ms, which is inside the bound with room for the API's
 * own read.
 */
export const LIVE_WEIGHT_POLL_MS = 100;

/**
 * Builds the reader that polls the weight route.
 *
 * The watch polls on the injected timer and hands each reading to the callback. The poll stops
 * when the returned function is called, so a component that goes away leaves no timer running.
 */
export function createPollingLiveWeightReader({
  client,
  pollIntervalMs = LIVE_WEIGHT_POLL_MS,
  timer = {
    start(callback: () => void, intervalMs: number) {
      const handle = setInterval(callback, intervalMs);
      handle.unref?.();
      return handle;
    },
    stop(handle: unknown) {
      clearInterval(handle as ReturnType<typeof setInterval>);
    },
  },
}: PollingLiveWeightReaderOptions): LiveWeightReader {
  return {
    isSupported: false,

    async read(scaleId, context) {
      return await client.get<ScaleReadingBody>(weightPath(scaleId, context));
    },

    watch(scaleId, context, onReading, onError) {
      let isRunning = true;

      const poll = async (): Promise<void> => {
        try {
          const reading = await client.get<ScaleReadingBody>(
            weightPath(scaleId, context),
          );
          if (!isRunning) {
            return;
          }
          onReading(reading);
        } catch (error) {
          if (!isRunning) {
            return;
          }
          onError(error);
        }
      };

      void poll();
      const handle = timer.start(() => {
        void poll();
      }, pollIntervalMs);

      return () => {
        isRunning = false;
        timer.stop(handle);
      };
    },
  };
}

/**
 * The reader that fails because the station cannot be reached.
 *
 * It exists so the panel can be rendered and tested without a station, and so a failure to reach
 * the station is reported as the station's own error rather than as an empty screen.
 */
export function createUnreachableLiveWeightReader(
  message: string,
): LiveWeightReader {
  const failure = (): ApiError =>
    new ApiError("STATION_UNREACHABLE", message, { isUnreachable: true });

  return {
    isSupported: false,
    async read() {
      throw failure();
    },
    watch(_scaleId, _context, _onReading, onError) {
      onError(failure());
      return () => undefined;
    },
  };
}
