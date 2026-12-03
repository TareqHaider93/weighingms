import { Writable } from "node:stream";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import { createAuditService } from "./audit-service";
import { InMemoryAuditRepository } from "./testing/in-memory-audit-repository";

const START = new Date("2026-12-01T08:00:00.000Z");

async function build() {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  await operators.save({
    operatorId: "sup-1",
    name: "S. Ahmed",
    badgeId: "B-9001",
    role: "SUPERVISOR",
    pinHash: await hasher.hash("7390"),
    active: true,
  });
  const clock = new TestClock(START);
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock,
    sessionTtlMinutes: 480,
  });
  const audit = createAuditService({
    repository: new InMemoryAuditRepository(),
    clock,
  });

  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  const app = createApp({
    logger,
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    audit,
  });

  const tokenFor = async (badgeId: string, pin: string) => {
    const response = await request(app)
      .post("/auth/sign-in")
      .send({ badgeId, pin });
    return (response.body as { token: string }).token;
  };
  const supervisorToken = await tokenFor("B-9001", "7390");
  const operatorToken = await tokenFor("B-1001", "4821");

  // Three events, ten minutes apart: OVERRIDE, REPRINT, OVERRIDE.
  await audit.record({
    type: "OVERRIDE",
    actorId: "sup-1",
    sessionId: "session-1",
    detail: { note: "first" },
  });
  clock.advanceMinutes(10);
  await audit.record({
    type: "REPRINT",
    actorId: "op-1",
    detail: { note: "second" },
  });
  clock.advanceMinutes(10);
  await audit.record({
    type: "OVERRIDE",
    actorId: "sup-1",
    detail: { note: "third" },
  });

  return {
    app,
    supervisorToken,
    operatorToken,
    logs: () => chunks.join(""),
  };
}

function notesOf(body: { events: { detail: { note: string } }[] }) {
  return body.events.map((event) => event.detail.note);
}

describe("GET /audit", () => {
  it("returns the events newest first, with type, actor, detail and time, to a supervisor", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/audit")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
    expect(notesOf(response.body)).toEqual(["third", "second", "first"]);
    expect(response.body.events[2]).toEqual({
      eventId: expect.any(String),
      type: "OVERRIDE",
      actorId: "sup-1",
      sessionId: "session-1",
      detail: { note: "first" },
      occurredAt: "2026-12-01T08:00:00.000Z",
    });
    expect("sessionId" in response.body.events[0]).toBe(false);
  });

  it("answers 401 without a session", async () => {
    const { app } = await build();

    const response = await request(app).get("/audit");

    expect(response.status).toBe(401);
  });

  it("answers 403 FORBIDDEN to an operator", async () => {
    const { app, operatorToken } = await build();

    const response = await request(app)
      .get("/audit")
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("filters by type", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/audit?type=REPRINT")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(notesOf(response.body)).toEqual(["second"]);
  });

  it("filters by date range, including the start and excluding the end", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/audit")
      .query({
        from: "2026-12-01T08:10:00.000Z",
        to: "2026-12-01T08:20:00.000Z",
      })
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(notesOf(response.body)).toEqual(["second"]);
  });

  it("limits the number of events", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/audit?limit=2")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(notesOf(response.body)).toEqual(["third", "second"]);
  });

  it.each([
    ["an unknown type", "type=SHRED", "AUDIT_QUERY_INVALID"],
    ["a type given twice", "type=OVERRIDE&type=REPRINT", "VALIDATION_ERROR"],
    ["a date that is not a date", "from=yesterday", "AUDIT_QUERY_INVALID"],
    ["an empty date", "to=", "AUDIT_QUERY_INVALID"],
    [
      "a range that ends before it starts",
      "from=2026-12-02&to=2026-12-01",
      "AUDIT_QUERY_INVALID",
    ],
    ["a limit that is not a number", "limit=many", "AUDIT_QUERY_INVALID"],
    ["a limit of zero", "limit=0", "AUDIT_QUERY_INVALID"],
    ["a limit that is too large", "limit=100000", "AUDIT_QUERY_INVALID"],
    ["an empty limit", "limit=", "AUDIT_QUERY_INVALID"],
  ])("answers 400 for %s", async (_name, queryText, code) => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get(`/audit?${queryText}`)
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(code);
  });

  it("has no route that creates, updates or deletes an event", async () => {
    const { app, supervisorToken } = await build();
    const agent = request(app);

    for (const method of ["put", "patch", "delete", "post"] as const) {
      const response = await agent[method]("/audit").set(
        "Authorization",
        `Bearer ${supervisorToken}`,
      );
      expect(response.status).toBe(404);
    }
  });

  it("never writes the token to the logs", async () => {
    const { app, supervisorToken, logs } = await build();

    await request(app)
      .get("/audit")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(logs()).not.toContain(supervisorToken);
  });
});

describe("createApp without an audit service", () => {
  it("does not expose the audit route", async () => {
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const app = createApp({
      logger,
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/audit");

    expect(response.status).toBe(404);
  });
});
