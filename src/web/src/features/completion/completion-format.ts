/**
 * The completion screen's formatting: weights, totals, elapsed time and the clock.
 *
 * Every function here is **pure**: it is given a number or a timestamp and returns the text the
 * operator reads. Nothing here reads a clock, and nothing here reaches for the API.
 *
 * **The weights are formatted the way the station's own ticket builder formats them.** The API's
 * `ticketQuantity` writes a dye in grams with three decimals and an auxiliary in kilograms with six,
 * and the preview on the screen has to agree with the label on the container — a preview that said
 * "1.2415 kg" where the label said "1.242 kg" would be a screen that argues with the printer.
 *
 * The quantities arrive as **integer milligrams** and are turned into text only here, at the screen
 * edge, as the coding standard asks.
 */

/** The kind of a component, as the ticket states it. */
export type ComponentKind = "DYE" | "AUXILIARY";

/**
 * The weight of a dye, in grams.
 *
 * The API's builder rounds to three decimals, and this does the same, so the screen and the label
 * show the same figure.
 */
export function gramsText(milligrams: number): string {
  return (milligrams / 1_000).toFixed(3);
}

/**
 * The weight of an auxiliary, in kilograms.
 *
 * Six decimals, as the API's builder writes it: an auxiliary is weighed on the 32 kg floor scale,
 * and a milligram is well below what that scale can say.
 */
export function kilogramsText(milligrams: number): string {
  return (milligrams / 1_000_000).toFixed(6);
}

/**
 * A component's weight, in the unit its kind is stated in.
 *
 * The unit is not decided here — it is carried by the ticket the API sends, and by the component's
 * own kind. This is only the milligram half of the answer.
 */
export function weightText(milligrams: number, kind: ComponentKind): string {
  return kind === "AUXILIARY"
    ? kilogramsText(milligrams)
    : gramsText(milligrams);
}

/**
 * The total that was dispensed, in kilograms.
 *
 * The mockup shows the total in kilograms whatever the batch is made of, because a total is a
 * total: "35.322 kg". Three decimals, so a dye's milligrams are not lost in the sum.
 */
export function totalText(totalMg: number): string {
  return (totalMg / 1_000_000).toFixed(3);
}

/**
 * How long the weighing took, as minutes and seconds.
 *
 * The elapsed time is the API's own number of milliseconds. The screen shows it and does not
 * recompute it from the two timestamps, because the API is the one that knows what it measured.
 *
 * A duration that is not a whole number of minutes keeps its seconds; one that is shows the
 * minutes alone, so "6 min" is not "6 min 00 s".
 */
export function elapsedText(elapsedMs: number): string {
  const safe = Math.max(0, elapsedMs);
  const totalSeconds = Math.floor(safe / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return `${String(seconds)} s`;
  }
  if (seconds === 0) {
    return `${String(minutes)} min`;
  }
  return `${String(minutes)} min ${String(seconds)} s`;
}

/**
 * The time of day of a timestamp, as `HH:MM:SS`.
 *
 * The timestamp is read in **UTC**, because the station's records are UTC and a station terminal
 * has no time zone of its own to be right about. The mockup's "CONFIRMED 07:48:22" is written in
 * the station's own time, which the station does not keep.
 *
 * A timestamp that cannot be read is shown as nothing at all, rather than as a wrong time.
 */
export function clockText(isoTimestamp: string | null): string | null {
  if (isoTimestamp === null) {
    return null;
  }
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const hours = String(Math.floor(parsed / 3_600_000) % 24).padStart(2, "0");
  const minutes = String(Math.floor(parsed / 60_000) % 60).padStart(2, "0");
  const seconds = String(Math.floor(parsed / 1_000) % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

/**
 * The date of a timestamp, as `YYYY-MM-DD`.
 *
 * A timestamp that cannot be read is shown as nothing at all.
 */
export function dateText(isoTimestamp: string | null): string | null {
  if (isoTimestamp === null) {
    return null;
  }
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const year = String(new Date(parsed).getUTCFullYear()).padStart(4, "0");
  const month = String(new Date(parsed).getUTCMonth() + 1).padStart(2, "0");
  const day = String(new Date(parsed).getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Whether a component's kind is the one the station states in kilograms.
 *
 * The kind comes from the API as a plain string, and the outside system's vocabulary is not closed:
 * a kind the station does not know is weighed and shown as a dye, which is the safe way round.
 */
export function isAuxiliary(kind: string): boolean {
  return kind === "AUXILIARY";
}

/**
 * A component's weight, as the ticket states it: the value and the unit.
 *
 * The rule is the station's own ticket builder's rule, so the preview and the printed label say
 * the same thing. A dye is in grams and an auxiliary is in kilograms.
 */
export function ticketWeight(
  milligrams: number,
  kind: string,
): { readonly value: string; readonly unit: string } {
  if (isAuxiliary(kind)) {
    return { value: kilogramsText(milligrams), unit: "kg" };
  }
  return { value: gramsText(milligrams), unit: "g" };
}
