/**
 * The one module that knows how to talk to the WeighingMS API.
 *
 * Every other module in the web app deals in typed values and never in URLs or headers. The client
 * carries the bearer token, turns the API's standard error body into a typed `ApiError`, and
 * distinguishes "the station said no" from "the station could not be reached" — the UI shows a
 * different message for each, and the difference matters: a wrong PIN is the operator's problem to
 * fix, an unreachable station is not.
 */

import { fill, readText } from "../text/text-table";
import { en } from "../text/locales/en";

/** The API's standard error body. */
interface ErrorBody {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}

/**
 * A failed call to the API.
 *
 * `code` is the API's own code, so the UI can tell the cases apart without reading the message.
 * `isUnreachable` is true when the station could not be reached at all — there was no answer to
 * read a code from.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Readonly<Record<string, unknown>>;
  readonly isUnreachable: boolean;

  constructor(
    code: string,
    message: string,
    options: {
      status?: number;
      details?: Record<string, unknown>;
      isUnreachable?: boolean;
      cause?: unknown;
    } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ApiError";
    this.code = code;
    this.status = options.status ?? 0;
    this.details = Object.freeze({ ...(options.details ?? {}) });
    this.isUnreachable = options.isUnreachable ?? false;
  }

  /** True when the station refused the credentials. */
  get isInvalidCredentials(): boolean {
    return this.code === "INVALID_CREDENTIALS";
  }
}

/** Where the client sends its calls. */
export interface ApiClientOptions {
  /** The base URL of the WeighingMS API, without a trailing slash. */
  readonly baseUrl: string;
  /**
   * The session token to present, or null when there is no session.
   *
   * It is read through a function rather than held as a value, so the client always presents the
   * token the session holds *now* and never a stale copy of one.
   */
  readonly getToken?: () => string | null;
  /** The `fetch` the client calls. It is injected so a test can answer without a server. */
  readonly fetch?: typeof globalThis.fetch;
}

/** The client the app uses. */
export interface ApiClient {
  /** The base URL the client calls. */
  readonly baseUrl: string;
  /** `GET` a path and read the answer as JSON. */
  get<T>(path: string): Promise<T>;
  /** `POST` a path with a JSON body and read the answer as JSON. */
  post<T>(path: string, body?: unknown): Promise<T>;
}

/** How the client is built. */
export function createApiClient({
  baseUrl,
  getToken = () => null,
  fetch: doFetch = globalThis.fetch,
}: ApiClientOptions): ApiClient {
  const root = baseUrl.replace(/\/+$/, "");

  async function send<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = { accept: "application/json" };
    if (token !== null) {
      headers["authorization"] = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    let response: Response;
    try {
      response = await doFetch(`${root}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (cause) {
      // The station could not be reached at all, so there is no code to read. The UI says so.
      throw new ApiError(
        "STATION_UNREACHABLE",
        readText(en, "errors.stationUnreachable"),
        {
          isUnreachable: true,
          cause,
        },
      );
    }

    if (!response.ok) {
      throw await toApiError(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  return {
    baseUrl: root,
    get: <T>(path: string) => send<T>("GET", path),
    post: <T>(path: string, body?: unknown) => send<T>("POST", path, body),
  };
}

/**
 * Turns a failed answer into a typed error.
 *
 * The API's body carries a machine-readable code, which is what the UI branches on. A body that is
 * not the expected shape is not trusted: the status alone is used, because a broken body must not
 * make the UI believe something the station did not say.
 */
async function toApiError(response: Response): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // A body that cannot be read is treated as no body at all: the status alone is used.
  }

  if (body !== null && typeof body.error?.code === "string") {
    return new ApiError(body.error.code, body.error.message, {
      status: response.status,
      details: body.error.details ?? {},
    });
  }
  return new ApiError(
    "UNEXPECTED_ERROR",
    fill(readText(en, "errors.unexpected"), {
      status: String(response.status),
    }),
    {
      status: response.status,
    },
  );
}
