/**
 * The completion screen's states, and the word the station shows for each of them.
 *
 * The write-back's states are the station's own (`CONFIRMED`, `PENDING`) and the print's are the
 * station's own too (`PRINTED`, `FAILED`). They are shown as **the text table's own words**, for the
 * same reason bolt 019 did not render the API's device labels and bolt 021 did not render the
 * outside system's status: a string that comes from the server cannot be translated, and a French
 * station cannot say "CONFIRMED" in French.
 *
 * A state the table does not know is shown as the API spelled it. The operator still has to be told
 * what the station actually said.
 */

/** The write-back's states, as the station knows them. */
export const WRITEBACK_STATES = ["CONFIRMED", "PENDING"] as const;

/** One of the write-back's states. */
export type WritebackState = (typeof WRITEBACK_STATES)[number];

/** The print's states, as the station knows them. */
export const PRINT_STATES = ["PRINTED", "FAILED"] as const;

/** One of the print's states. */
export type PrintState = (typeof PRINT_STATES)[number];

/**
 * The text table's key for the write-back's state, or null for a state the table does not know.
 */
export function writebackTextKey(state: string): string | null {
  switch (state) {
    case "CONFIRMED":
      return "completion.status.writeback.CONFIRMED";
    case "PENDING":
      return "completion.status.writeback.PENDING";
    default:
      return null;
  }
}

/**
 * The text table's key for the print's state, or null for a state the table does not know.
 */
export function printTextKey(state: string): string | null {
  switch (state) {
    case "PRINTED":
      return "completion.status.print.PRINTED";
    case "FAILED":
      return "completion.status.print.FAILED";
    default:
      return null;
  }
}

/**
 * The word for a state: the table's own when the table knows it, and the API's own spelling when
 * it does not.
 *
 * The caller asks for the word rather than for the key, because the fallback is part of the
 * answer: an operator has to be told what the station said even when the station has no word of its
 * own for it.
 */
export function stateWord(
  state: string,
  key: string | null,
  translate: (path: string) => string,
): string {
  return key === null ? state : translate(key);
}
