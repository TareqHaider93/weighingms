import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppError } from "../../src/shared/src/index";
import { checkDatabaseHealth } from "../../src/api/src/persistence/health";
import { createPrismaClient } from "../../src/api/src/persistence/prisma-client";

// Needs `pnpm db:up`, `pnpm --filter @weighingms/api prisma:generate` and `... db:push`.
try {
  process.loadEnvFile(); // the repository's .env (cwd is the repository root)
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
const runId = `foundation-test-${Date.now().toString()}`;

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  // Raw commands bypass the protected-record guard on purpose, to clean up this test's own data.
  await prisma.$runCommandRaw({
    delete: "FoundationProtectedProbe",
    deletes: [{ q: { label: { $regex: `^${runId}` } }, limit: 0 }],
  });
  await prisma.$disconnect();
});

describe("local MongoDB replica set", () => {
  it("reports healthy", async () => {
    const result = await checkDatabaseHealth(() =>
      prisma.$runCommandRaw({ ping: 1 }),
    );

    expect(result).toEqual({ status: "ok" });
  });

  it("accepts a multi-document transaction", async () => {
    const before = await prisma.foundationProbe.count();

    await prisma.$transaction([
      prisma.foundationProbe.create({ data: {} }),
      prisma.foundationProbe.create({ data: {} }),
    ]);

    expect(await prisma.foundationProbe.count()).toBe(before + 2);
  });

  it("rolls back a failed interactive transaction", async () => {
    const before = await prisma.foundationProbe.count();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.foundationProbe.create({ data: {} });
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");

    expect(await prisma.foundationProbe.count()).toBe(before);
  });

  it("refuses to update or delete a protected record", async () => {
    const created = await prisma.foundationProtectedProbe.create({
      data: { label: `${runId}-original` },
    });

    await expect(
      prisma.foundationProtectedProbe.update({
        where: { id: created.id },
        data: { label: "changed" },
      }),
    ).rejects.toBeInstanceOf(AppError);
    await expect(
      prisma.foundationProtectedProbe.delete({ where: { id: created.id } }),
    ).rejects.toBeInstanceOf(AppError);

    const stored = await prisma.foundationProtectedProbe.findUnique({
      where: { id: created.id },
    });
    expect(stored?.label).toBe(`${runId}-original`);
  });
});
