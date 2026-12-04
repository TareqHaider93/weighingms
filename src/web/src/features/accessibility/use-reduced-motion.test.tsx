import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  createReducedMotionReader,
  type MediaQueryListLike,
  type ReducedMotionReader,
} from "./reduced-motion";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * The hook over the reduced-motion seam.
 *
 * **The reader is injected, so the test drives the answer.** Nothing here touches the browser's own
 * settings, and nothing waits.
 */

/** A `matchMedia` the test answers either way, and can change its mind about. */
function matchMediaOf(matches: boolean): {
  readonly matchMedia: (query: string) => MediaQueryListLike;
  readonly setMatches: (next: boolean) => void;
} {
  let current = matches;
  const listeners: (() => void)[] = [];

  return {
    matchMedia: () => ({
      get matches() {
        return current;
      },
      addEventListener(_type, listener) {
        listeners.push(listener);
      },
      removeEventListener(_type, listener) {
        const index = listeners.indexOf(listener);
        if (index !== -1) {
          listeners.splice(index, 1);
        }
      },
    }),
    setMatches(next) {
      current = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
  };
}

describe("the hook", () => {
  it("says the motion is reduced when the reader says so", () => {
    const reader = createReducedMotionReader(matchMediaOf(true).matchMedia);

    const { result } = renderHook(() => useReducedMotion({ reader }));

    expect(result.current).toBe(true);
  });

  it("says the motion is not reduced when the reader says not", () => {
    const reader = createReducedMotionReader(matchMediaOf(false).matchMedia);

    const { result } = renderHook(() => useReducedMotion({ reader }));

    expect(result.current).toBe(false);
  });

  it("follows the reader when the setting changes", () => {
    const media = matchMediaOf(false);
    const reader = createReducedMotionReader(media.matchMedia);

    const { result } = renderHook(() => useReducedMotion({ reader }));

    expect(result.current).toBe(false);

    act(() => {
      media.setMatches(true);
    });

    expect(result.current).toBe(true);
  });

  it("asks the reader again when the setting changes", () => {
    let asked = 0;
    const listeners: (() => void)[] = [];
    const reader: ReducedMotionReader = {
      isReduced() {
        asked += 1;
        return true;
      },
      subscribe(listener) {
        listeners.push(listener);
        return () => {
          const index = listeners.indexOf(listener);
          if (index !== -1) {
            listeners.splice(index, 1);
          }
        };
      },
    };

    renderHook(() => useReducedMotion({ reader }));

    const before = asked;

    act(() => {
      listeners.forEach((listener) => {
        listener();
      });
    });

    expect(asked).toBeGreaterThan(before);
  });

  it("stops listening when it is unmounted", () => {
    const listeners: (() => void)[] = [];
    const reader: ReducedMotionReader = {
      isReduced: () => false,
      subscribe(listener) {
        listeners.push(listener);
        return () => {
          const index = listeners.indexOf(listener);
          if (index !== -1) {
            listeners.splice(index, 1);
          }
        };
      },
    };

    const { unmount } = renderHook(() => useReducedMotion({ reader }));

    expect(listeners).toHaveLength(1);

    unmount();

    expect(listeners).toHaveLength(0);
  });

  it("keeps the answer it was given when the reader cannot subscribe", () => {
    const reader: ReducedMotionReader = { isReduced: () => true };

    const { result } = renderHook(() => useReducedMotion({ reader }));

    expect(result.current).toBe(true);
  });
});
