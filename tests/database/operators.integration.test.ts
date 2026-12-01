import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuthService } from "../../src/api/src/auth/auth-service";
import { createPinHasher } from "../../src/api/src/auth/pin-hasher";
import { PrismaOperatorRepository } from "../../src/api/src/auth/prisma-operator-repository";
import { PrismaSessionRepository } from "../../src/api/src/auth/prisma-session-repository";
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
const runId = `auth-test-${Date.now().toString()}`;
const badgeId = `B-${runId}`;
const PIN = "4821";

const hasher = createPinHasher({ cost: 1024 });
const operators = new PrismaOperatorRepository(prisma);
const sessions = new PrismaSessionRepository(prisma);
const service = createAuthService({
  operators,
  sessions,
  hasher,
  clock: { now: () => new Date() },
  sessionTtlMinutes: 480,
});

async function rawFind(collection: string, filter: object) {
  const result = (await prisma.$runCommandRaw({
    find: collection,
    filter,
  })) as {
    cursor: { firstBatch: Record<string, unknown>[] };
  };
  return result.cursor.firstBatch;
}

beforeAll(async () => {
  await prisma.$connect();
  await operators.save({
    operatorId: runId,
    name: "Integration Operator",
    badgeId,
    role: "OPERATOR",
    pinHash: await hasher.hash(PIN),
    active: true,
  });
});

afterAll(async () => {
  await prisma.$runCommandRaw({
    delete: "Session",
    deletes: [{ q: { operatorId: runId }, limit: 0 }],
  });
  await prisma.$runCommandRaw({
    delete: "Operator",
    deletes: [{ q: { _id: runId }, limit: 0 }],
  });
  await prisma.$disconnect();
});

describe("operators and sessions in MongoDB", () => {
  it("stores the PIN only as a hash", async () => {
    const [stored] = await rawFind("Operator", { _id: runId });

    expect(stored?.["pinHash"]).toEqual(expect.stringMatching(/^scrypt\$/));
    expect(JSON.stringify(stored)).not.toContain(PIN);
  });

  it("signs in, stores only a token hash, and refuses the token after sign-out", async () => {
    const { token } = await service.signIn(badgeId, PIN);

    const [stored] = await rawFind("Session", { operatorId: runId });
    expect(stored?.["tokenHash"]).toEqual(
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
    expect(JSON.stringify(stored)).not.toContain(token);
    await expect(service.authenticate(token)).resolves.toMatchObject({
      operatorId: runId,
    });

    await service.signOut(token);

    await expect(service.authenticate(token)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    const [revoked] = await rawFind("Session", { operatorId: runId });
    expect(revoked?.["revoked"]).toBe(true);
  });

  it("refuses a wrong PIN and creates no new session", async () => {
    const before = (await rawFind("Session", { operatorId: runId })).length;

    await expect(service.signIn(badgeId, "0000")).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });

    expect((await rawFind("Session", { operatorId: runId })).length).toBe(
      before,
    );
  });
});
