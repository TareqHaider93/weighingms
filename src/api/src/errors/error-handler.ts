import { AppError, isAppError } from "@weighingms/shared";
import type { ErrorRequestHandler, RequestHandler } from "express";
import type { Logger } from "pino";

export interface ErrorHandlerOptions {
  logger: Logger;
  /** Include the stack trace in the response details. Only for development. */
  exposeStack: boolean;
}

/** Turns an unmatched route into the standard NOT_FOUND error. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new AppError("NOT_FOUND", "Route not found", {
      status: 404,
      details: { method: req.method, path: req.path },
    }),
  );
};

/**
 * The single place errors become responses. An AppError keeps its code and status; anything else becomes a generic
 * 500 so internal details never reach the client.
 */
export function createErrorHandler({
  logger,
  exposeStack,
}: ErrorHandlerOptions): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const appError = isAppError(error)
      ? error
      : new AppError("INTERNAL_ERROR", "An unexpected error occurred", {
          cause: error,
        });

    logFailure(logger, error, appError, req);

    const body = appError.toResponse();
    if (exposeStack && error instanceof Error && error.stack !== undefined) {
      body.error.details["stack"] = error.stack;
    }
    res.status(appError.status).json(body);
  };
}

/**
 * Writes the failure to the log, and never lets the logging take the answer down with it.
 *
 * **A logger that cannot serialise an error must not become the error.** The station's own
 * refusals carry a `message` inside frozen `details`, and the logger's error serialiser treats any
 * object with a string `message` as an error and tries to tag it — which fails on a frozen object.
 * The refusal itself was correct; only the write of it failed, and the operator would have been
 * shown a 500 instead of the reason.
 *
 * So the write is guarded: if serialising the error fails, the failure is logged in its plain form
 * — the code, the status, the method, the path and the message — and the request is answered with
 * the refusal it was always going to be answered with.
 */
function logFailure(
  logger: Logger,
  error: unknown,
  appError: AppError,
  req: { method: string; path: string },
): void {
  const level = appError.status >= 500 ? "error" : "warn";
  const context = {
    code: appError.code,
    status: appError.status,
    method: req.method,
    path: req.path,
  };

  try {
    logger[level]({ err: error, ...context }, "request failed");
  } catch {
    // The error could not be serialised. The plain context is enough to find the request, and the
    // message says what went wrong without the log trying to walk a frozen object again.
    try {
      logger[level](
        { ...context, message: appError.message },
        "request failed (the error could not be serialised)",
      );
    } catch {
      // The log is not writable either. There is nothing more to do but answer the request: a
      // station that cannot write its log must still refuse a weighing properly.
    }
  }
}
