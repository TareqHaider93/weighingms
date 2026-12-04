/**
 * The reduced-motion seam.
 *
 * **The rule is asked for, not read from `window` inside a component.** A component asks the reader
 * whether the operator has asked for less motion; the reader answers. That makes the rule testable: a
 * test hands the reader a `matchMedia` that says yes or no, and the component's behaviour follows.
 *
 * **Why a seam and not a direct read.** jsdom does not evaluate `@media`, so a CSS media query cannot be
 * proved by a component test — only by reading the stylesheet's text. A component that decides in
 * JavaScript *can* be proved by a component test, and a component that decides in CSS can be proved by
 * reading the sheet. **Both halves are proved, in the place each half can be proved.**
 *
 * **What reduced motion means here.** The station's motion is decoration, not information: the scan
 * beam sweeps, the progress fill slides, a button's colour changes on hover. None of it carries a fact
 * the operator has to read, so all of it may go. **What must stay** is every word and every state
 * change: a banner that appears is still a banner that appears, and the operator still has to be told
 * which banner it is.
 */

/** The media query that asks for less motion. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * The reader that answers whether less motion was asked for.
 *
 * It is a function rather than a value so the answer is read **now**, not captured when the reader was
 * built: an operator can change the setting while the terminal is open, and the screen should follow.
 */
export interface ReducedMotionReader {
  /** Whether the operator has asked for less motion. */
  isReduced(): boolean;
  /**
   * Calls the listener when the setting changes, and returns a function that stops it.
   *
   * **The reader owns the subscription, not the component.** A component that reached for
   * `window.matchMedia` itself would be reaching past the seam, and a test could not then drive the
   * change. A reader that cannot subscribe — a browser with no `matchMedia` — simply has nothing to
   * report, and the answer it gave stands for the whole of the session.
   */
  subscribe?(listener: () => void): () => void;
}

/**
 * The `matchMedia` the reader asks, in the shape it is used.
 *
 * It is narrowed to what the reader needs, so a test can hand in a one-line stub. The result carries
 * the `change` event when the browser has one.
 */
export interface MediaQueryListLike {
  readonly matches: boolean;
  addEventListener?(type: "change", listener: () => void): void;
  removeEventListener?(type: "change", listener: () => void): void;
}

export type MatchMediaLike = (query: string) => MediaQueryListLike;

/**
 * Builds the reader.
 *
 * The `matchMedia` is injected, so a test answers either way without touching the browser's own
 * settings. When it is not given, the real one is used — and a browser that has no `matchMedia` at all
 * is treated as asking for **full motion**, because that is the older behaviour and the safe default for
 * a screen whose information is in its words.
 */
export function createReducedMotionReader(
  matchMedia?: MatchMediaLike,
): ReducedMotionReader {
  const ask =
    matchMedia ??
    (typeof window === "undefined" || typeof window.matchMedia !== "function"
      ? undefined
      : (query: string) => window.matchMedia(query));

  return {
    isReduced(): boolean {
      if (ask === undefined) {
        return false;
      }
      try {
        return ask(REDUCED_MOTION_QUERY).matches;
      } catch {
        // A browser that throws when asked is treated as asking for no reduction. The screen still
        // works; it simply keeps its motion.
        return false;
      }
    },
    subscribe(listener: () => void): () => void {
      if (ask === undefined) {
        return () => {
          // Nothing was subscribed, so nothing is unsubscribed.
        };
      }
      let query: MediaQueryListLike;
      try {
        query = ask(REDUCED_MOTION_QUERY);
      } catch {
        return () => {
          // The browser refused the query, so there is nothing to listen to.
        };
      }
      if (typeof query.addEventListener !== "function") {
        return () => {
          // A browser without the change event has nothing to report; the answer stands.
        };
      }
      query.addEventListener("change", listener);
      return () => {
        query.removeEventListener?.("change", listener);
      };
    },
  };
}
