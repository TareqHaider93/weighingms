/**
 * The clock and the timer the poll loops use.
 *
 * Both are injected, so a test can move the clock and fire the timer by hand. That is what makes
 * the five-second rule provable: the test asserts the strip before and after a poll without any
 * real waiting, so it cannot be flaky and it cannot be slow.
 */

/** The clock the app reads the time from. */
export interface Clock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The timer the poll loops run on. */
export interface Timer {
  /** Runs the callback every `intervalMs` and returns a handle to stop it with. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The real clock: the machine's own time. */
export function createSystemClock(): Clock {
  return { now: () => Date.now() };
}

/** The real timer: a `setInterval` the app stops again when it unmounts. */
export function createRealTimer(): Timer {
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
