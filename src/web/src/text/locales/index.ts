import { en } from "./en";
import type { TextTable } from "../text-table";

/**
 * The locales the station knows.
 *
 * The English table is the only one so far (NFR-13: "UI text is English only but externalised for
 * later translation"). Adding a language means adding one file beside `en.ts` and one entry here;
 * nothing in a component changes, because no component knows which table it is reading.
 */
export const LOCALES = {
  en,
} as const;

/** The code of a language the station knows. */
export type LocaleCode = keyof typeof LOCALES;

/** The language shown first and the language every table is checked against. */
export const DEFAULT_LOCALE: LocaleCode = "en";

/** True when the value names a language the station knows. */
export function isLocaleCode(value: unknown): value is LocaleCode {
  return typeof value === "string" && Object.hasOwn(LOCALES, value);
}

/** The table for a language. An unknown code falls back to the default language. */
export function tableFor(locale: LocaleCode): TextTable {
  return LOCALES[locale] as TextTable;
}
