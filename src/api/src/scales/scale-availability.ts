import { isReadingStable } from "./reading-stability";
import type { ScaleReading } from "./scale-types";

/**
 * The availability rule: is the selected scale still there?
 *
 * The station's promise to the operator is a **time bound**: from the last good reading, at most
 * two seconds may pass before the number is replaced by "Scale unavailable". A failed call does
 * not refresh that clock; a successful reading does.
 *
 * The unavailable state is **sticky**. Once the scale has fallen quiet, it stays unavailable until
 * a successful **and stable** reading arrives. A reading that comes back while the weight is still
 * moving does not bring the live value back — after a dropout the operator must not be handed a
 * moving number.
 *
 * The clock is injected, so the two-second boundary is asserted exactly and nothing sleeps.
 */

/**
 * How long the station may go without a successful reading before the scale counts as unavailable.
 * The story's bound: "When 2 seconds pass, Then 'Scale unavailable' replaces the live value".
 */
export const SCALE_UNAVAILABLE_AFTER_MS = 2_000;

/** The clock the availability rule reads the time from. */
export interface AvailabilityClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** What the station knows about one scale's availability. */
export interface ScaleAvailability {
  /** Whether the scale counts as unavailable right now. */
  readonly isUnavailable: boolean;
  /** How long ago the last successful reading arrived, in milliseconds. */
  readonly silentForMs: number;
}

export interface ScaleAvailabilityTracker {
  /**
   * Records a reading the device gave.
   *
   * A stable reading also brings the scale back: after an outage, the value returns only once the
   * readings have settled.
   */
  observeReading(scaleId: string, reading: ScaleReading): void;
  /** Records that a call to the device failed. The silence clock keeps running. */
  observeFailure(scaleId: string): void;
  /** What the station knows about the scale right now. */
  availabilityOf(scaleId: string): ScaleAvailability;
  /** Whether the scale counts as unavailable right now. */
  isUnavailable(scaleId: string): boolean;
}

/** One scale's availability state. */
interface ScaleState {
  /**
   * When the last successful reading arrived, or when the station first heard of the scale when it
   * has never had one. The gap is measured from here.
   */
  lastSuccessAt: number;
  /**
   * When the scale last fell quiet, or undefined when it has not.
   *
   * The silence that reached the bound is remembered rather than recomputed on every question, so
   * the scale stays unavailable even after a moving reading restarts the silence clock. Only a
   * stable reading clears it.
   */
  quietSince: number | undefined;
}

export function createScaleAvailabilityTracker({
  clock,
}: {
  clock: AvailabilityClock;
}): ScaleAvailabilityTracker {
  const states = new Map<string, ScaleState>();

  function stateFor(scaleId: string): ScaleState {
    const existing = states.get(scaleId);
    if (existing !== undefined) {
      return existing;
    }
    // A scale the station has never heard from is measured from the moment it first hears of it.
    const created: ScaleState = {
      lastSuccessAt: clock.now(),
      quietSince: undefined,
    };
    states.set(scaleId, created);
    return created;
  }

  /**
   * Remembers the moment the silence reached the bound.
   *
   * The transition is made on the observation, so a station that nobody asks about is still a
   * station that has lost its scale, and the next thing it learns — a moving reading, say — finds
   * the scale already waiting for stability.
   */
  function noteSilence(state: ScaleState): void {
    if (state.quietSince !== undefined) {
      return;
    }
    if (clock.now() - state.lastSuccessAt >= SCALE_UNAVAILABLE_AFTER_MS) {
      state.quietSince = state.lastSuccessAt + SCALE_UNAVAILABLE_AFTER_MS;
    }
  }

  return {
    observeReading(scaleId, reading) {
      const state = stateFor(scaleId);
      // The silence that had built up is judged before the new reading is taken into account, so a
      // reading that arrives after a long silence finds the scale already waiting for stability.
      noteSilence(state);
      // The device answered, so the silence clock starts again from this reading.
      state.lastSuccessAt = clock.now();
      // A stable reading is what brings the scale back. An unstable one leaves the scale
      // unavailable, which is what the flapping edge case asks for.
      if (isReadingStable(reading.isStable)) {
        state.quietSince = undefined;
      }
    },

    observeFailure(scaleId) {
      const state = stateFor(scaleId);
      // The silence clock is not refreshed: the device did not answer, so the station has no newer
      // reading than the last one it was given.
      noteSilence(state);
    },

    availabilityOf(scaleId) {
      const state = states.get(scaleId);
      if (state === undefined) {
        // Nothing is known about this scale yet, so nothing is claimed about it either.
        return { isUnavailable: false, silentForMs: 0 };
      }
      const silentForMs = Math.max(0, clock.now() - state.lastSuccessAt);
      // The silence is judged here as well as on the observation, so a scale that fell quiet while
      // nobody was watching is still reported unavailable.
      noteSilence(state);
      return {
        isUnavailable: state.quietSince !== undefined,
        silentForMs,
      };
    },

    isUnavailable(scaleId) {
      return this.availabilityOf(scaleId).isUnavailable;
    },
  };
}
