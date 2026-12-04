import { describe, expect, it } from "vitest";

import {
  clockText,
  dateText,
  elapsedText,
  gramsText,
  isAuxiliary,
  kilogramsText,
  ticketWeight,
  totalText,
} from "./completion-format";

/**
 * The completion screen's formatting.
 *
 * These are the numbers the operator reads, and they are the numbers the mockup shows: a dye in
 * grams, an auxiliary in kilograms, the total in kilograms, and the elapsed time in minutes and
 * seconds.
 *
 * **The rule is the station's own ticket builder's rule.** The API's `ticketQuantity` writes a dye
 * in grams with three decimals and an auxiliary in kilograms with six, and the preview on the
 * screen has to agree with the label on the container.
 */
describe("the completion screen's formatting", () => {
  it("writes a dye's weight in grams, to three decimals", () => {
    expect(gramsText(1_241_500)).toBe("1241.500");
    expect(gramsText(94_200)).toBe("94.200");
    expect(gramsText(0)).toBe("0.000");
  });

  it("writes an auxiliary's weight in kilograms, to six decimals", () => {
    expect(kilogramsText(24_000_000)).toBe("24.000000");
    expect(kilogramsText(9_621_000)).toBe("9.621000");
  });

  it("writes the total in kilograms, to three decimals", () => {
    // The mockup's own total: "35.322 kg".
    expect(totalText(35_322_000)).toBe("35.322");
  });

  it("writes a component's weight in the unit its kind is stated in", () => {
    expect(ticketWeight(1_241_500, "DYE")).toEqual({
      value: "1241.500",
      unit: "g",
    });
    expect(ticketWeight(24_000_000, "AUXILIARY")).toEqual({
      value: "24.000000",
      unit: "kg",
    });
  });

  it("writes an unknown kind as a dye, which is the safe way round", () => {
    // The outside system's vocabulary is not closed, and a kind the station does not know is
    // weighed and shown in the finer unit rather than the coarser one.
    expect(ticketWeight(1_000_000, "SOLVENT")).toEqual({
      value: "1000.000",
      unit: "g",
    });
    expect(isAuxiliary("SOLVENT")).toBe(false);
    expect(isAuxiliary("AUXILIARY")).toBe(true);
  });

  it("writes the elapsed time as minutes and seconds", () => {
    // The mockup's own elapsed time: "6 min 41 s".
    expect(elapsedText(401_000)).toBe("6 min 41 s");
    expect(elapsedText(442_000)).toBe("7 min 22 s");
  });

  it("writes a whole number of minutes without the seconds", () => {
    expect(elapsedText(360_000)).toBe("6 min");
  });

  it("writes a duration under a minute in seconds alone", () => {
    expect(elapsedText(41_000)).toBe("41 s");
  });

  it("never writes a negative duration, because a clock that went backwards is wrong", () => {
    expect(elapsedText(-1_000)).toBe("0 s");
  });

  it("writes the time of day of a timestamp", () => {
    expect(clockText("2026-12-04T07:48:22.000Z")).toBe("07:48:22");
    expect(clockText("2026-12-04T00:05:09.000Z")).toBe("00:05:09");
  });

  it("writes the date of a timestamp", () => {
    expect(dateText("2026-12-04T07:48:22.000Z")).toBe("2026-12-04");
  });

  it("writes nothing at all for a timestamp that cannot be read", () => {
    // A wrong time on a summary would be worse than no time at all.
    expect(clockText("not a time")).toBeNull();
    expect(clockText(null)).toBeNull();
    expect(dateText("not a time")).toBeNull();
    expect(dateText(null)).toBeNull();
  });
});
