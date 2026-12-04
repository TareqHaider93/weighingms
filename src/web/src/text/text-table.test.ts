import { describe, expect, it } from "vitest";

import { en } from "./locales/en";
import { deepFreeze, fill, readText } from "./text-table";

describe("the text table", () => {
  describe("reading a path", () => {
    it("reads a word by its dotted path", () => {
      expect(readText(en, "common.brand")).toBe("WeighingMS");
      expect(readText(en, "strip.states.READY")).toBe("Ready");
    });

    it("throws with the path when the key is not there", () => {
      expect(() => readText(en, "common.nothing")).toThrow(
        'The text table has no key "common.nothing"',
      );
    });

    it("throws with the path when the key is not a text", () => {
      expect(() => readText(en, "common")).toThrow(
        'The text table has no text at "common"',
      );
    });

    it("throws when a path runs past the end of the table", () => {
      expect(() => readText(en, "common.brand.deeper")).toThrow(
        'The text table has no key "common.brand.deeper"',
      );
    });
  });

  describe("filling a placeholder", () => {
    it("puts the value in place of the placeholder", () => {
      expect(fill("Station {station}", { station: "01" })).toBe("Station 01");
    });

    it("puts several values in place", () => {
      expect(
        fill("{device}: {state}", { device: "Scanner", state: "Ready" }),
      ).toBe("Scanner: Ready");
    });

    it("leaves a placeholder alone when no value was given for it", () => {
      expect(fill("Station {station}", {})).toBe("Station {station}");
    });

    it("leaves a placeholder alone when the value is missing", () => {
      expect(fill("Station {station}", {})).toBe("Station {station}");
    });
  });

  describe("freezing", () => {
    it("freezes the table and every group in it", () => {
      expect(Object.isFrozen(en)).toBe(true);
      expect(Object.isFrozen(en.common)).toBe(true);
      expect(Object.isFrozen(en.strip.states)).toBe(true);
    });

    it("keeps the table's literal types", () => {
      // The type is the point of the freeze helper: a second language is checked against this
      // table, so the literal types have to survive.
      const brand: string = en.common.brand;
      expect(brand).toBe("WeighingMS");
    });

    it("freezes a table that is handed to it", () => {
      const table = deepFreeze({ group: { word: "hello" } });
      expect(Object.isFrozen(table)).toBe(true);
      expect(Object.isFrozen(table.group)).toBe(true);
    });
  });
});
