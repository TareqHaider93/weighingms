import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuditService } from "../../src/api/src/audit/audit-service";
import { PrismaAuditRepository } from "../../src/api/src/audit/prisma-audit-repository";
import { createPrismaClient } from "../../src/api/src/persistence/prisma-client";

// Needs the Docker database, `prisma:generate` and `db:push` (see the README).
try {
  process.loadEnvFile();
} catch {
  // No .env file: DATABASE_URL may already be set in the environment.
}
const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and start the database with `pnpm db:up`.",
  );
}

const prisma = createPrismaClient(databaseUrl);
const runId = `audit-test-${Date.now().toString()}`;
const repository = new PrismaAuditRepository(prisma);

// The clock moves one minute per event so that the order and the date range are predictable.
const START = new Date();
let minutesPassed = 0;
const service = createAuditService({
  repository,
  clock: {
    now: () => new Date(START.getTime() + minutesPassed++ * 60_000),
  },
});

/** Only this run's events, so other data in the database does not matter. */
async function ownEvents(filter: Parameters<typeof service.query>[0] = {}) {
  const events = await service.query({ ...filter, limit: 500 });
  return events.filter((event) => event.actorId === runId);
}

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  // Raw commands bypass the guard. Only this test uses them, to clean up its own events.
  await prisma.$runCommandRaw({
    delete: "AuditEvent",
    deletes: [{ q: { actorId: runId }, limit: 0 }],
  });
  await prisma.$disconnect();
});

describe("audit events in MongoDB", () => {
  it("stores each of the four event types with its actor, detail and time", async () => {
    const types = [
      "OVERRIDE",
      "ABANDON",
      "REPRINT",
      "CALIBRATION_BLOCK",
    ] as const;
    for (const type of types) {
      await service.record({
        type,
        actorId: runId,
        sessionId: `${runId}-session`,
        detail: { reason: `reason for ${type}`, nested: { count: 2 } },
      });
    }

    const stored = await ownEvents();

    expect(stored.map((event) => event.type).sort()).toEqual(
      [...types].sort(),
    );
    expect(stored[0]).toMatchObject({
      actorId: runId,
      sessionId: `${runId}-session`,
      detail: { reason: expect.any(String), nested: { count: 2 } },
    });
    expect(stored[0]?.occurredAt).toBeInstanceOf(Date);
  });

  it("stores an event without a session", async () => {
    await service.record({
      type: "REPRINT",
      actorId: runId,
      detail: { ticket: "T-1" },
    });

    const [newest] = await ownEvents({ type: "REPRINT" });

    expect(newest?.detail).toEqual({ ticket: "T-1" });
    expect(newest && "sessionId" in newest).toBe(false);
  });

  it("queries by type, newest first", async () => {
    const reprints = await ownEvents({ type: "REPRINT" });

    expect(reprints.length).toBeGreaterThanOrEqual(2);
    expect(reprints.every((event) => event.type === "REPRINT")).toBe(true);
    const times = reprints.map((event) => event.occurredAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("queries by date range, including the start and excluding the end", async () => {
    const all = await ownEvents();
    const oldest = all[all.length - 1];
    const newest = all[0];
    if (!oldest || !newest) {
      throw new Error("expected stored events");
    }

    const withoutNewest = await ownEvents({
      from: oldest.occurredAt,
      to: newest.occurredAt,
    });
    const afterNewest = await ownEvents({
      from: new Date(newest.occurredAt.getTime() + 1),
    });

    expect(withoutNewest.map((event) => event.eventId)).toEqual(
      all.slice(1).map((event) => event.eventId),
    );
    expect(afterNewest).toEqual([]);
  });

  it("refuses to change or delete an event through the guarded client", async () => {
    const [event] = await ownEvents();
    if (!event) {
      throw new Error("expected a stored event");
    }
    const where = { id: event.eventId };

    await expect(
      prisma.auditEvent.update({ where, data: { actorId: "someone-else" } }),
    ).rejects.toMatchObject({ code: "RECORD_IMMUTABLE" });
    await expect(
      prisma.auditEvent.updateMany({
        where,
        data: { actorId: "someone-else" },
      }),
    ).rejects.toMatchObject({ code: "RECORD_IMMUTABLE" });
    await expect(
      prisma.auditEvent.upsert({
        where,
        create: {
          id: event.eventId,
          type: "OVERRIDE",
          actorId: runId,
          detail: {},
          occurredAt: new Date(),
        },
        update: { actorId: "someone-else" },
      }),
    ).rejects.toMatchObject({ code: "RECORD_IMMUTABLE" });
    await expect(prisma.auditEvent.delete({ where })).rejects.toMatchObject({
      code: "RECORD_IMMUTABLE",
    });
    await expect(
      prisma.auditEvent.deleteMany({ where: { actorId: runId } }),
    ).rejects.toMatchObject({ code: "RECORD_IMMUTABLE" });

    const [unchanged] = await ownEvents();
    expect(unchanged).toEqual(event);
  });

  it("gives the repository no way to update or delete", () => {
    for (const name of ["update", "upsert", "delete", "deleteMany", "remove"]) {
      expect(name in repository).toBe(false);
    }
  });

  it("fails the record when the database cannot write, so the caller can refuse the action", async () => {
    const [existing] = await ownEvents();
    if (!existing) {
      throw new Error("expected a stored event");
    }
    // Appending an id that already exists makes the database refuse the write.
    const failing = createAuditService({
      repository: {
        append: () => repository.append(existing),
        query: (query) => repository.query(query),
      },
      clock: { now: () => new Date() },
    });

    await expect(
      failing.record({ type: "OVERRIDE", actorId: runId, detail: {} }),
    ).rejects.toMatchObject({ code: "AUDIT_WRITE_FAILED", status: 503 });
  });
});
