import { describe, expect, it } from "vitest";

import {
  isKnownQueueStatus,
  KNOWN_QUEUE_STATUSES,
  statusTextKey,
} from "./queue-status";

describe("the queue statuses", () => {
  it("knows the four statuses the outside system uses", () => {
    expect(KNOWN_QUEUE_STATUSES).toEqual([
      "QUEUED",
      "RELEASED",
      "WEIGHING",
      "WEIGHED",
    ]);
  });

  it("recognises a status it knows", () => {
    expect(isKnownQueueStatus("RELEASED")).toBe(true);
    expect(isKnownQueueStatus("WEIGHING")).toBe(true);
  });

  it("does not recognise a status it has never heard of", () => {
    // The outside system's vocabulary is not closed. A new state must not be mistaken for one the
    // station knows.
    expect(isKnownQueueStatus("ON_HOLD")).toBe(false);
    expect(isKnownQueueStatus("")).toBe(false);
  });
});

describe("the word for a status", () => {
  it("names the text table's key for every status it knows", () => {
    expect(statusTextKey("QUEUED")).toBe("queue.status.QUEUED");
    expect(statusTextKey("RELEASED")).toBe("queue.status.RELEASED");
    expect(statusTextKey("WEIGHING")).toBe("queue.status.WEIGHING");
    expect(statusTextKey("WEIGHED")).toBe("queue.status.WEIGHED");
  });

  it("names no key for a status it does not know", () => {
    // The outside system may add a state. The station shows what the outside system said for it,
    // because an operator has to be told either way.
    expect(statusTextKey("ON_HOLD")).toBeNull();
    expect(statusTextKey("CANCELLED")).toBeNull();
  });
});
