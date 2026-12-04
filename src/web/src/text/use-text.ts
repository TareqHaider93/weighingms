import { createContext, useContext } from "react";

import { DEFAULT_LOCALE, tableFor, type LocaleCode } from "./locales/index";
import { fill, readText, type TextTable } from "./text-table";

/**
 * The reader components use to get at the text table.
 *
 * Components never import a table directly: they ask for the reader, so the language can be chosen
 * in one place and a second language needs no component change.
 */
export interface TextReader {
  /** The language being shown. */
  readonly locale: LocaleCode;
  /** The text at a dotted path, e.g. `"strip.states.READY"`. */
  readonly t: (path: string) => string;
  /** The text at a dotted path with `{name}` placeholders filled in. */
  readonly tf: (
    path: string,
    values: Readonly<Record<string, string>>,
  ) => string;
}

/** The reader for one language. */
export function createTextReader(
  locale: LocaleCode = DEFAULT_LOCALE,
): TextReader {
  const table: TextTable = tableFor(locale);
  return {
    locale,
    t: (path) => readText(table, path),
    tf: (path, values) => fill(readText(table, path), values),
  };
}

/** Holds the reader for the tree below it. */
export const TextContext = createContext<TextReader>(createTextReader());

/** The reader for the component's part of the tree. */
export function useText(): TextReader {
  return useContext(TextContext);
}
