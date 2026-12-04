import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  isLocaleCode,
  LOCALES,
  tableFor,
  type LocaleCode,
} from "./locales/index";
import { createTextReader } from "./use-text";

describe("the locales", () => {
  it("knows English, and English is the one it shows first", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(Object.keys(LOCALES)).toEqual(["en"]);
  });

  it("gives the table for a language it knows", () => {
    expect(tableFor("en").common.brand).toBe("WeighingMS");
  });

  it("recognises a language it knows", () => {
    expect(isLocaleCode("en")).toBe(true);
  });

  it("does not recognise a language it does not know", () => {
    expect(isLocaleCode("fr")).toBe(false);
    expect(isLocaleCode(null)).toBe(false);
    expect(isLocaleCode(7)).toBe(false);
  });
});

describe("the text reader", () => {
  it("reads a word by its path", () => {
    const reader = createTextReader();
    expect(reader.t("signIn.title")).toBe("Operator sign-in");
  });

  it("fills a placeholder", () => {
    const reader = createTextReader();
    expect(reader.tf("header.stationLabel", { station: "Station 01" })).toBe(
      "Station 01",
    );
  });

  it("says which language it is reading", () => {
    const reader = createTextReader();
    expect(reader.locale).toBe("en");
  });

  it("throws with the path when the word is missing", () => {
    const reader = createTextReader();
    expect(() => reader.t("signIn.nothing")).toThrow(
      'The text table has no key "signIn.nothing"',
    );
  });

  it("reads any language it is given", () => {
    const reader = createTextReader("en" as LocaleCode);
    expect(reader.locale).toBe("en");
  });
});
