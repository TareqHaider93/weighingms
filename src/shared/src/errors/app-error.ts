export interface ErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

/** The standard error response of the WeighingMS API: `{ error: { code, message, details } }`. */
export interface ErrorResponse {
  error: ErrorBody;
}

export interface AppErrorOptions {
  /** HTTP status the API answers with. Defaults to 500. */
  status?: number;
  details?: Record<string, unknown>;
  cause?: unknown;
}

/** A typed application error. Domain code throws it; the API's error handler turns it into the standard response. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(code: string, message: string, options: AppErrorOptions = {}) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "AppError";
    this.code = code;
    this.status = options.status ?? 500;
    this.details = Object.freeze({ ...(options.details ?? {}) });
  }

  toResponse(): ErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: { ...this.details },
      },
    };
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
