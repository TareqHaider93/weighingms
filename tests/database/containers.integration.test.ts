import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createContainerService } from "../../src/api/src/containers/container-service";
import { PrismaContainerRepository } from "../../src/api/src/containers/prisma-container-repository";
import {
  seedContainers,
  TRAINING_CONTAINERS,
} from "../../src/api/src/containers/seed-containers";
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
const containers = new PrismaContainerRepository(prisma);
const service = createContainerService({ containers });

beforeAll(async () => {
  await prisma.$connect();
  // The training containers are ordinary seed data: seeding is safe to repeat and they are left in place.
  await seedContainers({ containers });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("containers in MongoDB", () => {
  it("reads the seeded containers back with the right tare in milligrams", async () => {
    await expect(service.lookup("C-12")).resolves.toEqual({
      containerId: "C-12",
      type: "BUCKET",
      tag: "CT-C-12",
      tareMg: 214_000,
    });
    await expect(service.lookup("D-03")).resolves.toMatchObject({
      type: "DRUM",
      tareMg: 1_850_000,
    });
  });

  it("finds a seeded container by its tag", async () => {
    await expect(service.lookup("CT-D-05")).resolves.toMatchObject({
      containerId: "D-05",
      tareMg: 1_850_000,
    });
  });

  it("refuses an unknown container", async () => {
    await expect(service.lookup("C-99")).rejects.toMatchObject({
      code: "CONTAINER_NOT_FOUND",
    });
  });

  it("refuses the container that is out of service", async () => {
    await expect(service.lookup("C-13")).rejects.toMatchObject({
      code: "CONTAINER_OUT_OF_SERVICE",
    });
  });

  it("does not duplicate containers when seeded again", async () => {
    const second = await seedContainers({ containers });

    expect(second).toEqual({
      created: 0,
      skipped: TRAINING_CONTAINERS.length,
    });
  });
});
