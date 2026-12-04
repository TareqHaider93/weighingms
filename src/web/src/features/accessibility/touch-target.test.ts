import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  CSS_PIXELS_PER_INCH,
  MM_PER_INCH,
  PRIMARY_ACTION_CLASSES,
  TOUCH_TARGET_CLASSES,
  TOUCH_TARGET_CSS,
  TOUCH_TARGET_MM,
  TOUCH_TARGET_PX,
  isTouchTargetSized,
} from "./touch-target";

/**
 * The 15 mm touch target rule.
 *
 * **The number is computed, not typed in.** A hard-coded 57 px would be a number somebody chose; a
 * number derived from the CSS reference pixel is a number somebody checked. So the tests below check
 * the arithmetic as well as the outcome.
 *
 * **The stylesheet is read as text.** jsdom does not evaluate a stylesheet, so a rule that lives in
 * CSS cannot be proved by a component test — only by reading the sheet. This is the same route bolt
 * 021 took for its own CSS rules.
 */

const SOURCE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const APP_CSS = join(SOURCE_ROOT, "styles", "app.css");

function stylesheet(): string {
  return readFileSync(APP_CSS, "utf8");
}

describe("the touch target rule", () => {
  it("asks for 15 millimetres", () => {
    expect(TOUCH_TARGET_MM).toBe(15);
  });

  it("knows how many millimetres are in an inch", () => {
    expect(MM_PER_INCH).toBe(25.4);
  });

  it("knows the CSS reference pixel is a 96th of an inch", () => {
    expect(CSS_PIXELS_PER_INCH).toBe(96);
  });

  it("computes 15 mm as at least 56.69 pixels", () => {
    const exact = (TOUCH_TARGET_MM / MM_PER_INCH) * CSS_PIXELS_PER_INCH;

    expect(exact).toBeGreaterThan(56.69);
    expect(exact).toBeLessThan(56.7);
  });

  it("rounds the pixel target up, never down", () => {
    expect(TOUCH_TARGET_PX).toBe(57);
    expect(TOUCH_TARGET_PX).toBeGreaterThanOrEqual(
      (TOUCH_TARGET_MM / MM_PER_INCH) * CSS_PIXELS_PER_INCH,
    );
  });

  it("states the rule in millimetres for the stylesheet", () => {
    expect(TOUCH_TARGET_CSS).toBe("15mm");
  });

  it("accepts a target that is at least the pixel target", () => {
    expect(isTouchTargetSized(TOUCH_TARGET_PX)).toBe(true);
    expect(isTouchTargetSized(60)).toBe(true);
    expect(isTouchTargetSized(200)).toBe(true);
  });

  it("rejects a target that is smaller than the rule", () => {
    expect(isTouchTargetSized(TOUCH_TARGET_PX - 1)).toBe(false);
    expect(isTouchTargetSized(44)).toBe(false);
  });

  it("rejects a length that is not a number", () => {
    expect(isTouchTargetSized(Number.NaN)).toBe(false);
    expect(isTouchTargetSized(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("the rule in the stylesheet", () => {
  it("states the millimetre rule as a custom property", () => {
    expect(stylesheet()).toContain("--touch-target-min: 15mm");
  });

  it("states the pixel fallback as a custom property", () => {
    expect(stylesheet()).toContain("--touch-target-px: 57px");
  });

  it("takes the larger of the two for the key", () => {
    expect(stylesheet()).toMatch(
      /\.key\s*\{[^}]*min-height:\s*max\(var\(--touch-target-min\),\s*var\(--touch-target-px\)\)/s,
    );
  });

  it("takes the larger of the two for the digit key", () => {
    expect(stylesheet()).toMatch(/\.key-digit\s*\{[^}]*min-height:\s*max\(/s);
  });

  it("takes the larger of the two for the queue row's key", () => {
    expect(stylesheet()).toMatch(/\.queue-pick\s*\{[^}]*min-height:\s*max\(/s);
  });

  it("takes the larger of the two for the banner's retry", () => {
    expect(stylesheet()).toMatch(
      /\.banner-retry\s*\{[^}]*min-height:\s*max\(/s,
    );
  });
});

describe("the classes that carry the rule", () => {
  it("names the primary action classes", () => {
    expect(PRIMARY_ACTION_CLASSES).toContain("key");
    expect(PRIMARY_ACTION_CLASSES).toContain("queue-pick");
    expect(PRIMARY_ACTION_CLASSES).toContain("banner-retry");
  });

  it("gives every primary action class a rule in the stylesheet", () => {
    const sheet = stylesheet();

    for (const className of PRIMARY_ACTION_CLASSES) {
      expect(sheet).toContain(`.${className}`);
    }
  });

  it("gives every class that carries the rule a rule in the stylesheet", () => {
    const sheet = stylesheet();

    for (const className of TOUCH_TARGET_CLASSES) {
      expect(sheet).toContain(`.${className}`);
    }
  });
});
