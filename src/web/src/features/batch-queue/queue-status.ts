/**
 * The outside system's status, and the word the station shows for it.
 *
 * The API sends the status as the outside system spells it (`QUEUED`, `RELEASED`, `WEIGHING`,
 * `WEIGHED`). That spelling cannot be translated, so it is not what the operator reads: the station
 * shows the text table's own word for the statuses it knows, exactly as bolt 019 showed the text
 * table's device names rather than the API's device labels.
 *
 * A status the table does not know is shown as the outside system spelled it. The vocabulary is not
 * closed, and an operator has to be told what the outside system actually said even when the
 * station has no word of its own for it.
 */

/** The statuses the station knows a word for. */
export const KNOWN_QUEUE_STATUSES = [
  "QUEUED",
  "RELEASED",
  "WEIGHING",
  "WEIGHED",
] as const;

/** One of the statuses the station knows a word for. */
export type KnownQueueStatus = (typeof KNOWN_QUEUE_STATUSES)[number];

/** True when the status is one the station knows a word for. */
export function isKnownQueueStatus(value: string): value is KnownQueueStatus {
  return (KNOWN_QUEUE_STATUSES as readonly string[]).includes(value);
}

/**
 * The text table's key for a status.
 *
 * The key is named rather than the word, so the caller asks the table for the word and the table
 * decides what it says. A status the station does not know has no key: the caller shows the
 * outside system's own spelling for it instead.
 */
export function statusTextKey(status: string): string | null {
  switch (status) {
    case "QUEUED":
      return "queue.status.QUEUED";
    case "RELEASED":
      return "queue.status.RELEASED";
    case "WEIGHING":
      return "queue.status.WEIGHING";
    case "WEIGHED":
      return "queue.status.WEIGHED";
    default:
      return null;
  }
}
