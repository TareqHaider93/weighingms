/**
 * The text table's type, and the helpers that read it.
 *
 * The English table is the reference: `TextTable` is its type, so a table written for another
 * language is checked against it at compile time and a missing key is a build error rather than a
 * blank on the shop floor.
 */

/** Every visible string in the app. One table per language. */
export type TextTable = typeof import("./locales/en").en;

/**
 * Freezes a table and everything in it.
 *
 * The table is frozen all the way down, not only at the top: a table whose nested groups can still
 * be written to is a table where one screen's word can be changed under another screen's feet.
 *
 * The type is kept exactly as it was given. `Object.freeze` widens a literal's type, and the table
 * has to keep its literal types so that a second language is checked against the first.
 */
export function deepFreeze<T extends Record<string, unknown>>(table: T): T {
  for (const value of Object.values(table)) {
    if (
      typeof value === "object" &&
      value !== null &&
      !Object.isFrozen(value)
    ) {
      deepFreeze(value as Record<string, unknown>);
    }
  }
  return Object.freeze(table);
}

/**
 * Replaces `{name}` in a text with the value.
 *
 * The table's placeholders are written `{name}`, so a translator sees the whole sentence rather than
 * a fragment, and the order of the parts stays theirs to choose.
 */
export function fill(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? whole) : whole,
  );
}

/**
 * Reads a dotted path out of a table.
 *
 * A path that is not there is a mistake in the code, not a condition to handle at runtime, so this
 * throws with the path in the message. A half-translated table then fails loudly in the test
 * instead of showing an empty box on the shop floor.
 */
export function readText(table: TextTable, path: string): string {
  const parts = path.split(".");
  let current: unknown = table;

  for (const part of parts) {
    if (typeof current !== "object" || current === null) {
      throw new Error(`The text table has no key "${path}"`);
    }
    const next = (current as Record<string, unknown>)[part];
    if (next === undefined) {
      throw new Error(`The text table has no key "${path}"`);
    }
    current = next;
  }

  if (typeof current !== "string") {
    throw new Error(`The text table has no text at "${path}"`);
  }
  return current;
}
