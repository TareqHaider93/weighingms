/**
 * The touch target rule: a primary action is at least 15 millimetres across.
 *
 * **15 mm is a physical measurement and CSS does not know about glass.** CSS knows about CSS pixels, and
 * the CSS specification defines the reference pixel as **1/96 of an inch**. So 15 mm is a computable
 * length, and this module is where that computation lives:
 *
 * ```text
 * 15 mm = 15 / 25.4 inch = 0.5905511811 inch
 *      = 0.5905511811 x 96 px
 *      = 56.692913386 px
 * ```
 *
 * The rule is therefore **57 px**, rounded **up**: a target that is 56.69 px long satisfies the rule in
 * mathematics and fails it on the shop floor, where a millimetre is a millimetre.
 *
 * **The stylesheet states the rule in `mm` first**, with the pixel value as the fallback, so the physical
 * size survives a display whose density is not 96 dpi:
 *
 * ```css
 * --touch-target-min: 15mm;
 * .key { min-height: max(var(--touch-target-min), 57px); }
 * ```
 *
 * The `max()` is the point: the guarantee is the **larger** of the two, so a browser that understands
 * `mm` gives at least 15 mm and a browser that does not gives the same physical size through the pixel
 * route.
 *
 * **What this cannot cover, stated rather than hidden.** A browser zoomed below 100 %, an OS display
 * scaling below 1.0, or a display that reports a density the CSS pixel does not match would all make the
 * physical target smaller than 15 mm. No CSS-only rule survives those, and fixing them would need a
 * JavaScript measurement of the screen's physical size — which a kiosk terminal cannot be relied on to
 * report. **The station is expected to run at 100 % zoom**, and that is a configuration fact about the
 * terminal rather than a rule the UI can enforce.
 */

/**
 * The minimum touch target, in millimetres.
 *
 * NFR-07 asks for 15 mm: *"Operable on a touchscreen with gloves — touch targets at least 15 mm;
 * primary actions one touch."*
 */
export const TOUCH_TARGET_MM = 15;

/** How many millimetres are in an inch. */
export const MM_PER_INCH = 25.4;

/**
 * How many CSS pixels are in an inch.
 *
 * The CSS specification's own definition of the reference pixel: one CSS pixel is 1/96 of an inch.
 */
export const CSS_PIXELS_PER_INCH = 96;

/**
 * The minimum touch target, in CSS pixels.
 *
 * `TOUCH_TARGET_MM` millimetres, computed from the reference pixel, **rounded up**. 15 mm is
 * 56.6929… px, and 57 px is the first whole number of pixels that is at least 15 mm.
 */
export const TOUCH_TARGET_PX = Math.ceil(
  (TOUCH_TARGET_MM / MM_PER_INCH) * CSS_PIXELS_PER_INCH,
);

/**
 * The minimum touch target as a CSS length.
 *
 * The `mm` value is what the stylesheet uses, because it is the physical measurement the rule is about.
 * The pixel value is the fallback for a browser that does not understand it.
 */
export const TOUCH_TARGET_CSS = `${TOUCH_TARGET_MM}mm`;

/**
 * Whether a length in CSS pixels is at least the touch target.
 *
 * The comparison is against the **rounded-up** pixel target, so a length that is exactly the
 * mathematical 15 mm — 56.69 px — is **not** accepted, because a browser cannot paint a fraction of a
 * pixel and the operator would get 56 px.
 */
export function isTouchTargetSized(px: number): boolean {
  return Number.isFinite(px) && px >= TOUCH_TARGET_PX;
}

/**
 * The CSS classes that carry the touch target rule.
 *
 * A component that renders a primary action must carry one of them. The list is here so that the test
 * can walk the components and check they all do, rather than trusting that a future component remembers.
 */
export const TOUCH_TARGET_CLASSES = [
  "key",
  "key-digit",
  "key-primary",
  "key-ghost",
  "key-wide",
  "queue-pick",
  "banner-retry",
] as const;

/**
 * The classes whose **whole area** is the target, rather than only the text on them.
 *
 * A primary action is reached with a gloved finger, so the target is the whole key and not the word in
 * the middle of it. These are the classes a test looks for when it asks "is this a button an operator
 * aims at?".
 */
export const PRIMARY_ACTION_CLASSES = [
  "key",
  "queue-pick",
  "banner-retry",
] as const;
