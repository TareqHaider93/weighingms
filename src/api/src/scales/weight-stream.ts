import type { ScalePort } from "./scale-port";
import type { ScaleReading } from "./scale-types";

/**
 * The live weight stream: the station's end of the scale's readings.
 *
 * The stream polls the adapter and keeps the latest reading. It is the only place that decides
 * which reading is current, so the out-of-order rule has exactly one home: a reading that is older
 * than the one already held is dropped, and the latest reading by time wins.
 *
 * The clock and the timer are injected, so the lag the stream promises can be asserted against a
 * clock the test drives by hand rather than against a wall clock.
 */

/**
 * The largest gap the station may leave between the reading's own timestamp and the moment it is
 * handed on. NFR-01 puts the bound at 200 ms; the station leaves room inside it for the push.
 */
export const MAX_DISPLAY_LAG_MS = 200;

/** How often the stream asks the device for a reading. */
export const DEFAULT_POLL_INTERVAL_MS = 50;

/** The clock the stream reads the time from. */
export interface StreamClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The timer the stream polls on. It is injected so a test can drive the polls by hand. */
export interface StreamTimer {
  /** Runs the callback every `intervalMs`, and returns a handle to stop it with. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The real timer: a `setInterval` the stream stops again when the subscriber goes away. */
export function createRealStreamTimer(): StreamTimer {
  return {
    start(callback, intervalMs) {
      const handle = setInterval(callback, intervalMs);
      handle.unref?.();
      return handle;
    },
    stop(handle) {
      clearInterval(handle as ReturnType<typeof setInterval>);
    },
  };
}

/** What the stream hands to its subscriber: the reading, and how far behind it was when it was handed on. */
export interface StreamedReading {
  readonly reading: ScaleReading;
  /** How long the reading had been waiting, in milliseconds, when the stream handed it on. */
  readonly lagMs: number;
}

export interface WeightStreamOptions {
  /** The device side the stream reads from. */
  readonly scale: ScalePort;
  /** The clock the stream reads the time from. */
  readonly clock: StreamClock;
  /** The timer the stream polls on. */
  readonly timer: StreamTimer;
  /** How often the stream asks the device for a reading, in milliseconds. */
  readonly pollIntervalMs?: number;
}

export interface WeightStream {
  /**
   * Starts polling the scale and hands every fresh reading to the subscriber.
   *
   * The returned handle stops the polling. Two subscribers on the same scale share one poll, so a
   * second screen does not double the traffic to the device.
   */
  subscribe(
    scaleId: string,
    onReading: (streamed: StreamedReading) => void,
    onError: (error: unknown) => void,
  ): () => void;
  /** The latest reading the stream holds for a scale, or undefined when it has none yet. */
  latest(scaleId: string): ScaleReading | undefined;
  /** Stops every poll. The stream calls this when the process shuts down. */
  stopAll(): void;
}

/**
 * Compares two readings by the instant they name.
 *
 * The device stamps every reading, and the station must not go backwards in time: a reading that
 * arrives late is older than the one already held and is dropped. Two readings with the same
 * timestamp but different values are also refused, because a device cannot have produced two
 * different readings at the same instant and the station must not guess which one is real.
 */
export function isNewerReading(
  candidate: ScaleReading,
  held: ScaleReading | undefined,
): boolean {
  if (held === undefined) {
    return true;
  }
  const candidateAt = Date.parse(candidate.readAt);
  const heldAt = Date.parse(held.readAt);
  if (Number.isNaN(candidateAt) || Number.isNaN(heldAt)) {
    // A reading with an unreadable timestamp cannot be placed in time, so it is refused rather
    // than assumed to be current.
    return false;
  }
  if (candidateAt > heldAt) {
    return true;
  }
  return (
    candidateAt === heldAt &&
    candidate.netMg === held.netMg &&
    candidate.grossMg === held.grossMg &&
    candidate.tareMg === held.tareMg
  );
}

export function createWeightStream({
  scale,
  clock,
  timer,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
}: WeightStreamOptions): WeightStream {
  /** One scale's polling state: the reading it holds, and who is listening. */
  interface Subscription {
    readonly scaleId: string;
    readonly onReading: (streamed: StreamedReading) => void;
    readonly onError: (error: unknown) => void;
  }

  interface PollState {
    /** The scale this state belongs to. */
    readonly scaleId: string;
    /** The latest reading the station holds for this scale. */
    reading: ScaleReading | undefined;
    /** The listeners waiting for the next reading. */
    readonly listeners: Set<Subscription>;
    /** The handle of the running poll, when there is one. */
    handle: unknown;
  }

  const polls = new Map<string, PollState>();

  function stateFor(scaleId: string): PollState {
    const existing = polls.get(scaleId);
    if (existing !== undefined) {
      return existing;
    }
    const created: PollState = {
      scaleId,
      reading: undefined,
      listeners: new Set(),
      handle: undefined,
    };
    polls.set(scaleId, created);
    return created;
  }

  function stopPoll(state: PollState): void {
    if (state.handle !== undefined) {
      timer.stop(state.handle);
      state.handle = undefined;
    }
  }

  async function poll(state: PollState): Promise<void> {
    try {
      // The adapter's tolerant read is preferred when it offers one: a device that sends no stable
      // flag then streams readings that are simply never stable, instead of failing the poll with an
      // unusable answer. An adapter that has not been widened yet is still read the strict way.
      const reading = await (scale.getWeightState ?? scale.getWeight).call(
        scale,
        state.scaleId,
      );
      // The device's own id is checked against the scale that was asked, so a reading that belongs
      // to another scale can never reach a subscriber that asked for this one.
      if (reading.scaleId !== state.scaleId) {
        return;
      }
      if (!isNewerReading(reading, state.reading)) {
        return;
      }
      state.reading = reading;
      const lagMs = Math.max(0, clock.now() - Date.parse(reading.readAt));
      const streamed: StreamedReading = { reading, lagMs };
      for (const listener of state.listeners) {
        listener.onReading(streamed);
      }
    } catch (error) {
      for (const listener of state.listeners) {
        listener.onError(error);
      }
    }
  }

  function startPoll(state: PollState): void {
    if (state.handle !== undefined) {
      return;
    }
    state.handle = timer.start(() => {
      void poll(state);
    }, pollIntervalMs);
  }

  return {
    subscribe(scaleId, onReading, onError) {
      const state = stateFor(scaleId);
      const subscription: Subscription = { scaleId, onReading, onError };
      state.listeners.add(subscription);
      startPoll(state);

      return () => {
        state.listeners.delete(subscription);
        if (state.listeners.size === 0) {
          stopPoll(state);
        }
      };
    },

    latest(scaleId) {
      return polls.get(scaleId)?.reading;
    },

    stopAll() {
      for (const state of polls.values()) {
        stopPoll(state);
        state.listeners.clear();
      }
      polls.clear();
    },
  };
}
