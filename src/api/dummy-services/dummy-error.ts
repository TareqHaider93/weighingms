import type { ErrorRequestHandler, RequestHandler } from "express";
import type { Logger } from "pino";

/**
 * The error format of the dummy external system. It is deliberately not the WeighingMS API format, so the adapter has
 * to translate it, as it would for a real outside system.
 */
export interface DummyErrorBody {
  httpStatus: number;
  errorCode: string;
  errorMessage: string;
}

/** An error the dummy system answers with: an HTTP status, a machine-readable code and a message. */
export class DummyError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "DummyError";
    this.status = status;
    this.code = code;
  }

  toBody(): DummyErrorBody {
    return {
      httpStatus: this.status,
      errorCode: this.code,
      errorMessage: this.message,
    };
  }
}

/** Turns an unmatched route into a 404 in the dummy's format. */
export const dummyNotFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new DummyError(
      404,
      "ROUTE_NOT_FOUND",
      `No route for ${req.method} ${req.path}`,
    ),
  );
};

function isInvalidJson(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}

function toDummyError(error: unknown): DummyError {
  if (error instanceof DummyError) {
    return error;
  }
  if (isInvalidJson(error)) {
    return new DummyError(
      400,
      "INVALID_JSON",
      "The request body is not valid JSON",
    );
  }
  return new DummyError(500, "INTERNAL_ERROR", "An unexpected error occurred");
}

/** The single place errors become responses. Unknown errors become a generic 500 with no internal details. */
export function createDummyErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const dummyError = toDummyError(error);
    logger[dummyError.status >= 500 ? "error" : "warn"](
      {
        err: error,
        code: dummyError.code,
        status: dummyError.status,
        method: req.method,
        path: req.path,
      },
      "dummy request failed",
    );
    res.status(dummyError.status).json(dummyError.toBody());
  };
}
