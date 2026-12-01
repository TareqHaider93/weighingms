import { AppError } from "@weighingms/shared";

/** Operations that change or remove an existing record. They are refused on protected models. */
export const BLOCKED_OPERATIONS = [
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
] as const;

/**
 * Confirmed weighing records are immutable (BRD DR-02): a correction is a new record that references the original.
 * Raw database commands are not covered by this guard, so repositories must never expose them.
 */
export function assertMutationAllowed(
  model: string,
  operation: string,
  protectedModels: ReadonlySet<string>,
): void {
  const blocked: readonly string[] = BLOCKED_OPERATIONS;
  if (protectedModels.has(model) && blocked.includes(operation)) {
    throw new AppError(
      "RECORD_IMMUTABLE",
      "Confirmed records cannot be changed or deleted",
      {
        status: 409,
        details: { model, operation },
      },
    );
  }
}

interface QueryHookArguments {
  model: string;
  operation: string;
  args: unknown;
  query: (args: unknown) => Promise<unknown>;
}

/** A Prisma client extension (`client.$extends(...)`) that applies the guard to every model operation. */
export function createProtectedRecordsExtension(
  protectedModels: ReadonlySet<string>,
) {
  return {
    name: "protected-records",
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: QueryHookArguments): Promise<unknown> {
          assertMutationAllowed(model, operation, protectedModels);
          return query(args);
        },
      },
    },
  };
}
