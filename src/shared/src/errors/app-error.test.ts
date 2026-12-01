import { describe, expect, it } from "vitest";

import { AppError, isAppError } from "./app-error";

describe("AppError", () => {
  it("is an Error that carries a code and a message", () => {
    const error = new AppError(
      "WEIGHT_OUT_OF_TOLERANCE",
      "Weight is outside the acceptable range",
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.code).toBe("WEIGHT_OUT_OF_TOLERANCE");
    expect(error.message).toBe("Weight is outside the acceptable range");
  });

  it("defaults to HTTP status 500 and empty details", () => {
    const error = new AppError("SOMETHING_FAILED", "Something failed");

    expect(error.status).toBe(500);
    expect(error.details).toEqual({});
  });

  it("keeps a custom status and details", () => {
    const error = new AppError("WEIGHT_OUT_OF_TOLERANCE", "Out of tolerance", {
      status: 409,
      details: { targetMg: 94000, actualMg: 94600 },
    });

    expect(error.status).toBe(409);
    expect(error.details).toEqual({ targetMg: 94000, actualMg: 94600 });
  });

  it("builds the standard error response", () => {
    const error = new AppError("BATCH_NOT_RELEASED", "Not released", {
      status: 409,
      details: { batchId: "B-24188" },
    });

    expect(error.toResponse()).toEqual({
      error: {
        code: "BATCH_NOT_RELEASED",
        message: "Not released",
        details: { batchId: "B-24188" },
      },
    });
  });

  it("returns a copy of the details so callers cannot change the error", () => {
    const error = new AppError("X", "x", { details: { a: 1 } });

    const response = error.toResponse();
    response.error.details["a"] = 2;

    expect(error.toResponse().error.details).toEqual({ a: 1 });
  });

  it("does not let later changes to the input details alter the error", () => {
    const input: Record<string, unknown> = { a: 1 };
    const error = new AppError("X", "x", { details: input });

    input["a"] = 2;

    expect(error.details).toEqual({ a: 1 });
  });

  it("keeps the cause", () => {
    const cause = new Error("database down");
    const error = new AppError("DB_UNAVAILABLE", "Database unavailable", {
      status: 503,
      cause,
    });

    expect(error.cause).toBe(cause);
  });
});

describe("isAppError", () => {
  it("recognises an AppError", () => {
    expect(isAppError(new AppError("X", "x"))).toBe(true);
  });

  it("does not recognise a plain Error", () => {
    expect(isAppError(new Error("x"))).toBe(false);
  });

  it("does not recognise a look-alike object or a non-object", () => {
    expect(
      isAppError({ code: "X", message: "x", status: 500, details: {} }),
    ).toBe(false);
    expect(isAppError(null)).toBe(false);
    expect(isAppError("AppError")).toBe(false);
  });
});
