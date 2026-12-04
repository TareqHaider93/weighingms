import { describe, expect, it } from "vitest";

import {
  idempotencyKeyFor,
  printIdempotencyKeyFor,
  reprintIdempotencyKeyFor,
} from "./idempotency-key";

describe("the idempotency key", () => {
  it("is the same for the same session and the same batch", () => {
    const first = idempotencyKeyFor("session-1", "B-24187");
    const second = idempotencyKeyFor("session-1", "B-24187");

    expect(first).toBe(second);
  });

  it("is different for another session on the same batch", () => {
    const first = idempotencyKeyFor("session-1", "B-24187");
    const second = idempotencyKeyFor("session-2", "B-24187");

    expect(first).not.toBe(second);
  });

  it("is different for another batch in the same session", () => {
    const first = idempotencyKeyFor("session-1", "B-24187");
    const second = idempotencyKeyFor("session-1", "B-24190");

    expect(first).not.toBe(second);
  });

  it("is hex text, so it can travel as a header value", () => {
    const key = idempotencyKeyFor("session-1", "B-24187");

    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("never contains the session id or the batch id in the clear", () => {
    const key = idempotencyKeyFor("session-1", "B-24187");

    expect(key).not.toContain("session-1");
    expect(key).not.toContain("B-24187");
  });

  it("cannot be confused with another key by shifting the two parts", () => {
    // "session-1B-24187" and "session-1" with batch "B-24187" must not collide, so the parts
    // are separated by a character that cannot appear in either.
    const first = idempotencyKeyFor("session-1B", "24187");
    const second = idempotencyKeyFor("session-1", "B-24187");

    expect(first).not.toBe(second);
  });
});

describe("the print idempotency key", () => {
  it("is the same for the same session and the same batch", () => {
    expect(printIdempotencyKeyFor("session-1", "B-24187")).toBe(
      printIdempotencyKeyFor("session-1", "B-24187"),
    );
  });

  it("is different for another session on the same batch", () => {
    expect(printIdempotencyKeyFor("session-1", "B-24187")).not.toBe(
      printIdempotencyKeyFor("session-2", "B-24187"),
    );
  });

  it("is different for another batch in the same session", () => {
    expect(printIdempotencyKeyFor("session-1", "B-24187")).not.toBe(
      printIdempotencyKeyFor("session-1", "B-24190"),
    );
  });

  it("is never the same as a consumption key for the same session and batch", () => {
    // The two derivations are separate postings, so they must not share a key.
    expect(printIdempotencyKeyFor("session-1", "B-24187")).not.toBe(
      idempotencyKeyFor("session-1", "B-24187"),
    );
  });

  it("is hex text, so it can be stored and shown", () => {
    expect(printIdempotencyKeyFor("session-1", "B-24187")).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it("never contains the session id or the batch id in the clear", () => {
    const key = printIdempotencyKeyFor("session-1", "B-24187");

    expect(key).not.toContain("session-1");
    expect(key).not.toContain("B-24187");
  });
});

describe("the reprint idempotency key", () => {
  it("is never the same as the first print's key", () => {
    expect(reprintIdempotencyKeyFor("session-1", "B-24187", 0)).not.toBe(
      printIdempotencyKeyFor("session-1", "B-24187"),
    );
  });

  it("gives every reprint its own key", () => {
    expect(reprintIdempotencyKeyFor("session-1", "B-24187", 0)).not.toBe(
      reprintIdempotencyKeyFor("session-1", "B-24187", 1),
    );
  });

  it("is the same for the same attempt", () => {
    expect(reprintIdempotencyKeyFor("session-1", "B-24187", 1)).toBe(
      reprintIdempotencyKeyFor("session-1", "B-24187", 1),
    );
  });
});
