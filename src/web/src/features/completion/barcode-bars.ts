/**
 * The bars of the ticket's barcode.
 *
 * **The bars are a drawing, not a symbology.** The station does not know what symbology the
 * printer uses, so the preview draws a deterministic pattern of its own and the human-readable id
 * is printed beneath it. The pattern is `aria-hidden` and carries no meaning a reader could mistake
 * for the real thing — the text below it is what identifies the label.
 *
 * The seed is folded from the barcode's own text, so the same barcode always draws the same bars: a
 * label that changed shape every time the screen was redrawn would look like a different label.
 */

/** How many bars the pattern draws. */
const DEFAULT_BAR_COUNT = 52;

/**
 * The seed of a barcode's pattern.
 *
 * The barcode's characters are folded into a single number. It is a plain sum-and-shift rather than
 * a hash: the pattern only has to be stable and different for different barcodes, and a stable
 * pattern is easier to reason about than a stable hash.
 */
function seedOf(barcode: string): number {
  let seed = 7;
  for (const character of barcode) {
    seed = (seed * 31 + character.charCodeAt(0)) % 2147483648;
  }
  return seed;
}

/**
 * The widths of the barcode's bars, in pixels.
 *
 * Each width is one, two or three pixels, as the mockup draws them. The pattern is deterministic:
 * the same barcode always gives the same widths.
 */
export function barcodeBars(
  barcode: string,
  count: number = DEFAULT_BAR_COUNT,
): readonly number[] {
  const widths: number[] = [];
  let seed = seedOf(barcode);

  for (let index = 0; index < count; index += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    widths.push(1 + (seed % 3));
  }

  return widths;
}
