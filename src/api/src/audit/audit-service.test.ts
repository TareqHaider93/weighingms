import { AppError } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import { TestClock } from "../auth/testing/in-memory-repositories";
import { AUDIT_EVENT_TYPES, type AuditEventType } from "./audit-event";
import {
  createAuditService,
  DEFAULT_QUERY_LIMIT,
  MAX_DETAIL_BYTES,
  MAX_QUERY_LIMIT,
} from "./audit-service";
import { InMemoryAuditRepository } from "./testing/in-memory-audit-repository";

const START = new Date("2026-12-01T08:00:00.000Z");

function build() {
  const repository = new InMemoryAuditRepository();
  const clock = new TestClock(START);
  const service = createAuditService({ repository, clock });
  return { service, repository, clock };
}

async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("record", () => {
  it.each([...AUDIT_EVENT_TYPES])(
    "stores a %s event with its type, actor, detail and time",
    async (type) => {
      const { service, repository } = build();

      const event = await service.record({
        type,
        actorId: "op-9",
        sessionId: "session-1",
        detail: { reason: "scale drift", componentCode: "C-12" },
      });

      expect(event).toEqual({
        eventId: expect.any(String),
        type,
        actorId: "op-9",
        sessionId: "session-1",
        detail: { reason: "scale drift", componentCode: "C-12" },
        occurredAt: START,
      });
      expect(repository.all()).toEqual([event]);
    },
  );

  it("takes the time from the clock, not from the caller", async () => {
    const { service, clock } = build();
    clock.advanceMinutes(90);

    const event = await service.record({
      type: "REPRINT",
      actorId: "op-1",
      detail: {},
    });

    expect(event.occurredAt).toEqual(new Date("2026-12-01T09:30:00.000Z"));
  });

  it("gives every event its own id", async () => {
    const { service } = build();
    const input = { type: "ABANDON", actorId: "op-1", detail: {} } as const;

    const first = await service.record(input);
    const second = await service.record(input);

    expect(first.eventId).not.toBe(second.eventId);
  });

  it("leaves the session out when there is none", async () => {
    const { service } = build();

    const event = await service.record({
      type: "CALIBRATION_BLOCK",
      actorId: "op-1",
      detail: { scale: "S-2" },
    });

    expect("sessionId" in event).toBe(false);
  });

  it("keeps a copy of the detail, so later changes by the caller do not alter the event", async () => {
    const { service, repository } = build();
    const detail = { reason: "first", nested: { count: 1 } };

    await service.record({ type: "OVERRIDE", actorId: "sup-1", detail });
    detail.nested.count = 2;
    detail.reason = "second";

    expect(repository.all()[0]?.detail).toEqual({
      reason: "first",
      nested: { count: 1 },
    });
  });

  it("fails with 503 when the event cannot be written, so the caller can refuse the action", async () => {
    const { service, repository } = build();
    const cause = new Error("connection lost");
    vi.spyOn(repository, "append").mockRejectedValue(cause);

    const error = await failureOf(
      service.record({ type: "OVERRIDE", actorId: "sup-1", detail: {} }),
    );

    expect(error.code).toBe("AUDIT_WRITE_FAILED");
    expect(error.status).toBe(503);
    expect(error.cause).toBe(cause);
    expect(repository.all()).toHaveLength(0);
  });

  it("accepts a detail of exactly the size limit and refuses one byte more", async () => {
    const { service } = build();
    const overhead = JSON.stringify({ text: "" }).length;
    const fits = { text: "x".repeat(MAX_DETAIL_BYTES - overhead) };
    const tooBig = { text: "x".repeat(MAX_DETAIL_BYTES - overhead + 1) };

    await expect(
      service.record({ type: "OVERRIDE", actorId: "sup-1", detail: fits }),
    ).resolves.toBeDefined();
    const error = await failureOf(
      service.record({ type: "OVERRIDE", actorId: "sup-1", detail: tooBig }),
    );
    expect(error.code).toBe("AUDIT_EVENT_INVALID");
    expect(error.status).toBe(400);
  });

  it("counts bytes, not characters, against the size limit", async () => {
    const { service } = build();
    const overhead = JSON.stringify({ text: "" }).length;
    // Each of these characters takes three bytes in UTF-8.
    const text = "€".repeat(Math.ceil((MAX_DETAIL_BYTES - overhead) / 3) + 1);
    expect(text.length).toBeLessThan(MAX_DETAIL_BYTES);

    const error = await failureOf(
      service.record({ type: "OVERRIDE", actorId: "sup-1", detail: { text } }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
  });

  it.each([
    ["pin", { pin: "4821" }],
    ["PIN", { PIN: "4821" }],
    ["supervisorPin", { supervisorPin: "4821" }],
    ["pinHash", { pinHash: "scrypt$x" }],
    ["token", { token: "abc" }],
    ["session_token", { session_token: "abc" }],
    ["password", { password: "abc" }],
    ["authorization", { authorization: "Bearer abc" }],
    ["a nested pin", { form: { values: [{ pin: "4821" }] } }],
  ])("refuses a detail with %s in it", async (_name, detail) => {
    const { service, repository } = build();

    const error = await failureOf(
      service.record({ type: "OVERRIDE", actorId: "sup-1", detail }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
    expect(JSON.stringify(error.toResponse())).not.toContain("4821");
    expect(repository.all()).toHaveLength(0);
  });

  it("accepts ordinary keys that merely look similar to secret names", async () => {
    const { service } = build();

    await expect(
      service.record({
        type: "OVERRIDE",
        actorId: "sup-1",
        detail: { shipping: "x", margin: 1, tokenCount: 2, pinned: true },
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    ["an array", [1, 2]],
    ["null", null],
    ["text", "detail"],
  ])("refuses a detail that is %s", async (_name, detail) => {
    const { service } = build();

    const error = await failureOf(
      service.record({
        type: "OVERRIDE",
        actorId: "sup-1",
        detail: detail as never,
      }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
  });

  it("refuses a detail that cannot be turned into JSON", async () => {
    const { service } = build();
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;

    const error = await failureOf(
      service.record({
        type: "OVERRIDE",
        actorId: "sup-1",
        detail: circular as never,
      }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
  });

  it("refuses an event type that is not one of the four", async () => {
    const { service, repository } = build();

    const error = await failureOf(
      service.record({
        type: "DELETE_EVERYTHING" as AuditEventType,
        actorId: "sup-1",
        detail: {},
      }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
    expect(repository.all()).toHaveLength(0);
  });

  it.each([[""], ["   "]])("refuses an empty actor (%j)", async (actorId) => {
    const { service } = build();

    const error = await failureOf(
      service.record({ type: "OVERRIDE", actorId, detail: {} }),
    );

    expect(error.code).toBe("AUDIT_EVENT_INVALID");
  });
});

describe("query", () => {
  async function seeded() {
    const context = build();
    const { service, clock } = context;
    const plan: [AuditEventType, string][] = [
      ["OVERRIDE", "first"],
      ["REPRINT", "second"],
      ["OVERRIDE", "third"],
      ["ABANDON", "fourth"],
    ];
    for (const [type, note] of plan) {
      await service.record({ type, actorId: "sup-1", detail: { note } });
      clock.advanceMinutes(10);
    }
    return context;
  }

  const notesOf = (events: { detail: unknown }[]) =>
    events.map((event) => (event.detail as { note: string }).note);

  it("returns every event, newest first", async () => {
    const { service } = await seeded();

    const events = await service.query({});

    expect(notesOf(events)).toEqual(["fourth", "third", "second", "first"]);
  });

  it("returns only events of the requested type", async () => {
    const { service } = await seeded();

    const events = await service.query({ type: "OVERRIDE" });

    expect(notesOf(events)).toEqual(["third", "first"]);
  });

  it("includes the start of the date range and excludes its end", async () => {
    const { service } = await seeded();

    const events = await service.query({
      from: new Date("2026-12-01T08:10:00.000Z"),
      to: new Date("2026-12-01T08:30:00.000Z"),
    });

    expect(notesOf(events)).toEqual(["third", "second"]);
  });

  it("combines type and date range", async () => {
    const { service } = await seeded();

    const events = await service.query({
      type: "OVERRIDE",
      from: new Date("2026-12-01T08:10:00.000Z"),
    });

    expect(notesOf(events)).toEqual(["third"]);
  });

  it("returns nothing when no event matches", async () => {
    const { service } = await seeded();

    expect(await service.query({ type: "CALIBRATION_BLOCK" })).toEqual([]);
  });

  it("keeps the newest first when two events share the same time", async () => {
    const { service } = build();
    await service.record({ type: "REPRINT", actorId: "a", detail: { n: 1 } });
    await service.record({ type: "REPRINT", actorId: "a", detail: { n: 2 } });

    const events = await service.query({});

    expect(events.map((event) => event.detail["n"])).toEqual([2, 1]);
  });

  it("limits the number of events returned", async () => {
    const { service } = await seeded();

    const events = await service.query({ limit: 2 });

    expect(notesOf(events)).toEqual(["fourth", "third"]);
  });

  it("applies the default limit when none is given", async () => {
    const { service, repository } = build();
    const query = vi.spyOn(repository, "query");

    await service.query({});

    expect(query).toHaveBeenCalledWith({ limit: DEFAULT_QUERY_LIMIT });
  });

  it("accepts the largest limit", async () => {
    const { service } = build();

    const events = await service.query({ limit: MAX_QUERY_LIMIT });

    expect(events).toEqual([]);
  });

  it.each([[0], [-1], [1.5], [MAX_QUERY_LIMIT + 1], [Number.NaN]])(
    "refuses the limit %s",
    async (limit) => {
      const { service } = build();

      const error = await failureOf(service.query({ limit }));

      expect(error.code).toBe("AUDIT_QUERY_INVALID");
      expect(error.status).toBe(400);
    },
  );

  it("refuses a type that is not one of the four", async () => {
    const { service } = build();

    const error = await failureOf(
      service.query({ type: "NOPE" as AuditEventType }),
    );

    expect(error.code).toBe("AUDIT_QUERY_INVALID");
  });

  it.each([["from"], ["to"]])("refuses an invalid %s date", async (field) => {
    const { service } = build();

    const error = await failureOf(
      service.query({ [field]: new Date("not a date") }),
    );

    expect(error.code).toBe("AUDIT_QUERY_INVALID");
  });

  it("refuses a range that ends before it starts", async () => {
    const { service } = build();

    const error = await failureOf(
      service.query({
        from: new Date("2026-12-02T00:00:00.000Z"),
        to: new Date("2026-12-01T00:00:00.000Z"),
      }),
    );

    expect(error.code).toBe("AUDIT_QUERY_INVALID");
  });
});

describe("immutability", () => {
  it("offers no way to update or delete an event", () => {
    const { service, repository } = build();

    for (const name of [
      "update",
      "updateMany",
      "upsert",
      "delete",
      "deleteMany",
      "remove",
      "save",
    ]) {
      expect(name in service).toBe(false);
      expect(name in repository).toBe(false);
    }
  });

  it("does not let a caller change a stored event through a query result", async () => {
    const { service } = build();
    await service.record({
      type: "OVERRIDE",
      actorId: "sup-1",
      detail: { reason: "original" },
    });

    const [first] = await service.query({});
    (first?.detail as { reason: string }).reason = "tampered";
    const [again] = await service.query({});

    expect(again?.detail).toEqual({ reason: "original" });
  });
});
