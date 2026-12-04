import { PrismaClient } from "../../generated/prisma/client";
import { createProtectedRecordsExtension } from "./protected-records";

/** Models whose records are immutable once written. Each unit adds its own record models here. */
export const PROTECTED_MODELS: ReadonlySet<string> = new Set([
  "FoundationProtectedProbe",
  "AuditEvent",
  // The confirmed weighing records (bolt 023): append-only, and a correction is a new record
  // that names the original.
  "WeighingRecord",
]);

/** Creates the Prisma client with the protected-record guard applied. Needs `prisma generate` to have run. */
export function createPrismaClient(databaseUrl: string) {
  return new PrismaClient({ datasourceUrl: databaseUrl }).$extends(
    createProtectedRecordsExtension(PROTECTED_MODELS),
  );
}

export type AppPrismaClient = ReturnType<typeof createPrismaClient>;
