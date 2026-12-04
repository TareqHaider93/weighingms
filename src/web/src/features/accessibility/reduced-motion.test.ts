import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  REDUCED_MOTION_QUERY,
  createReducedMotionReader,
  type MediaQueryListLike,
} from "./reduced-motion";

/**
 * The reduced-motion seam.
 *
 * **jsdom does not evaluate `@media`,** so the CSS half of the rule is proved by reading the
 * stylesheet, and the JavaScript half is proved here — through the reader the components ask.
 */

const SOURCE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const APP_CSS = join(SOURCE_ROOT, "styles", "app.css");

function stylesheet(): string {
  return readFileSync(APP_CSS, "utf8");
}

/** A `matchMedia` the test answers either way. */
function matchMediaOf(matches: boolean): (query: string) => MediaQueryListLike {
  return () => ({ matches });
}

describe("the reader", () => {
  it("asks the standard query", () => {
    expect(REDUCED_MOTION_QUERY).toBe("(prefers-reduced-motion: reduce)");
  });

  it("says the motion is reduced when the query matches", () => {
    const reader = createReducedMotionReader(matchMediaOf(true));

    expect(reader.isReduced()).toBe(true);
  });

  it("says the motion is not reduced when the query does not match", () => {
    const reader = createReducedMotionReader(matchMediaOf(false));

    expect(reader.isReduced()).toBe(false);
  });

  it("asks the query it names", () => {
    let asked = "";
    const reader = createReducedMotionReader((query) => {
      asked = query;
      return { matches: false };
    });

    reader.isReduced();

    expect(asked).toBe(REDUCED_MOTION_QUERY);
  });

  it("reads the answer now rather than keeping the one it was built with", () => {
    let matches = false;
    const reader = createReducedMotionReader(() => ({ matches }));

    expect(reader.isReduced()).toBe(false);

    matches = true;

    expect(reader.isReduced()).toBe(true);
  });

  it("treats a browser that throws as asking for no reduction", () => {
    const reader = createReducedMotionReader(() => {
      throw new Error("no media queries here");
    });

    expect(reader.isReduced()).toBe(false);
  });

  it("treats a browser with no matchMedia as asking for full motion", () => {
    const reader = createReducedMotionReader(undefined);

    expect(reader.isReduced()).toBe(false);
  });
});

describe("the reader's subscription", () => {
  it("reports a change to the listener", () => {
    const listeners: (() => void)[] = [];
    const reader = createReducedMotionReader(() => ({
      matches: false,
      addEventListener(_type, listener) {
        listeners.push(listener);
      },
      removeEventListener() {
        // The test does not need to check the removal here.
      },
    }));

    let reported = 0;
    reader.subscribe?.(() => {
      reported += 1;
    });

    listeners.forEach((listener) => {
      listener();
    });

    expect(reported).toBe(1);
  });

  it("stops reporting when the subscription is stopped", () => {
    let held: (() => void) | null = null;
    const reader = createReducedMotionReader(() => ({
      matches: false,
      addEventListener(_type, listener) {
        held = listener;
      },
      removeEventListener(_type, listener) {
        if (held === listener) {
          held = null;
        }
      },
    }));

    let reported = 0;
    const stop = reader.subscribe?.(() => {
      reported += 1;
    });

    stop?.();

    expect(held).toBeNull();
    expect(reported).toBe(0);
  });

  it("has nothing to report when the browser has no change event", () => {
    const reader = createReducedMotionReader(() => ({ matches: false }));

    let reported = 0;
    const stop = reader.subscribe?.(() => {
      reported += 1;
    });

    stop?.();

    expect(reported).toBe(0);
  });
});

describe("the rule in the stylesheet", () => {
  it("carries the query", () => {
    expect(stylesheet()).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("turns the scan beam's sweep off", () => {
    expect(stylesheet()).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.beam::before\s*\{[\s\S]*?animation:\s*none/,
    );
  });

  it("turns the fill's transition off", () => {
    expect(stylesheet()).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.fill\s*\{[\s\S]*?transition:\s*none/,
    );
  });

  it("shortens every animation and transition to nothing", () => {
    expect(stylesheet()).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?animation-duration:\s*0\.001ms\s*!important/,
    );
    expect(stylesheet()).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?transition-duration:\s*0\.001ms\s*!important/,
    );
  });
});
