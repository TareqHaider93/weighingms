import { AppError } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import {
  assertMutationAllowed,
  BLOCKED_OPERATIONS,
  createProtectedRecordsExtension,
} from "./protected-records";

const protectedModels = new Set(["WeighingRecord"]);

describe("assertMutationAllowed", () => {
  it.each([...BLOCKED_OPERATIONS])(
    "rejects %s on a protected model with RECORD_IMMUTABLE",
    (operation) => {
      try {
        assertMutationAllowed("WeighingRecord", operation, protectedModels);
        expect.unreachable("expected an AppError");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("RECORD_IMMUTABLE");
        expect((error as AppError).status).toBe(409);
        expect((error as AppError).details).toEqual({
          model: "WeighingRecord",
          operation,
        });
      }
    },
  );

  it.each([
    "findMany",
    "findFirst",
    "findUnique",
    "count",
    "aggregate",
    "create",
    "createMany",
  ])("allows %s on a protected model", (operation) => {
    expect(() =>
      assertMutationAllowed("WeighingRecord", operation, protectedModels),
    ).not.toThrow();
  });

  it("allows every operation on a model that is not protected", () => {
    for (const operation of [...BLOCKED_OPERATIONS, "create"]) {
      expect(() =>
        assertMutationAllowed("Operator", operation, protectedModels),
      ).not.toThrow();
    }
  });
});

describe("createProtectedRecordsExtension", () => {
  const hook =
    createProtectedRecordsExtension(protectedModels).query.$allModels
      .$allOperations;

  it("forwards an allowed operation to the database query", async () => {
    const query = vi.fn().mockResolvedValue({ id: "1" });

    const result = await hook({
      model: "WeighingRecord",
      operation: "create",
      args: { data: { a: 1 } },
      query,
    });

    expect(result).toEqual({ id: "1" });
    expect(query).toHaveBeenCalledWith({ data: { a: 1 } });
  });

  it("refuses an update on a protected model without calling the database", async () => {
    const query = vi.fn();

    await expect(
      hook({ model: "WeighingRecord", operation: "update", args: {}, query }),
    ).rejects.toBeInstanceOf(AppError);

    expect(query).not.toHaveBeenCalled();
  });

  it("names itself so it can be recognised in the client", () => {
    expect(createProtectedRecordsExtension(protectedModels).name).toBe(
      "protected-records",
    );
  });
});
