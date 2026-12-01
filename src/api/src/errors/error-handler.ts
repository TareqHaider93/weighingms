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

    logger[appError.status >= 500 ? "error" : "warn"](
      {
        err: error,
        code: appError.code,
        status: appError.status,
        method: req.method,
        path: req.path,
      },
      "request failed",
    );

    const body = appError.toResponse();
    if (exposeStack && error instanceof Error && error.stack !== undefined) {
      body.error.details["stack"] = error.stack;
    }
    res.status(appError.status).json(body);
  };
}
