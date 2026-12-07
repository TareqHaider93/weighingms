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

/** One event of a server-sent-event stream. */
export interface StreamEvent {
  /** The event's name, when the stream gave one. */
  readonly event: string;
  /** The event's data, as the server wrote it. */
  readonly data: string;
}

/** The client the app uses. */
export interface ApiClient {
  /** The base URL the client calls. */
  readonly baseUrl: string;
  /** `GET` a path and read the answer as JSON. */
  get<T>(path: string): Promise<T>;
  /** `POST` a path with a JSON body and read the answer as JSON. */
  post<T>(path: string, body?: unknown): Promise<T>;
  /**
   * Opens a server-sent-event stream and hands each event to the callback.
   *
   * The token travels in the request's own header, because the browser's `EventSource` cannot carry
   * one — and the stream route is behind the session guard, so a stream opened without the token
   * would be refused with a 401 on every connection.
   *
   * It is optional because a test fake has no stream to offer, and such a client falls back to
   * polling. The returned function closes the stream.
   */
  readonly stream?: (
    path: string,
    onEvent: (event: StreamEvent) => void,
    onError: (error: unknown) => void,
  ) => () => void;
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

  /**
   * Opens a server-sent-event stream.
   *
   * The stream is read off the response's own body, because `EventSource` cannot send the bearer
   * token and the stream route is behind the session guard. The frames are split on the blank line
   * that ends an event, and each frame's `data:` lines are handed over as one event.
   */
  function openStream(
    path: string,
    onEvent: (event: StreamEvent) => void,
    onError: (error: unknown) => void,
  ): () => void {
    const token = getToken();
    const headers: Record<string, string> = { accept: "text/event-stream" };
    if (token !== null) {
      headers["authorization"] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    let isClosed = false;

    const fail = (cause: unknown): void => {
      if (isClosed) {
        return;
      }
      isClosed = true;
      onError(
        new ApiError(
          "STATION_UNREACHABLE",
          readText(en, "errors.stationUnreachable"),
          { isUnreachable: true, cause },
        ),
      );
    };

    void (async (): Promise<void> => {
      try {
        const response = await doFetch(`${root}${path}`, {
          method: "GET",
          headers,
          signal: controller.signal,
        });

        if (!response.ok) {
          fail(await toApiError(response));
          return;
        }

        const body = response.body;
        if (body === null) {
          fail(new Error("The stream carried no body"));
          return;
        }

        const reader = body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) {
            break;
          }
          buffer += decoder.decode(chunk.value, { stream: true });

          let boundary = buffer.indexOf("\n\n");
          while (boundary !== -1) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const event = readFrame(frame);
            if (event !== null) {
              onEvent(event);
            }
            boundary = buffer.indexOf("\n\n");
          }
        }
      } catch (cause) {
        // A stream that is closed on purpose is not a failure: the reader asked for it to stop.
        if (!isClosed && !controller.signal.aborted) {
          fail(cause);
        }
      }
    })();

    return () => {
      isClosed = true;
      controller.abort();
    };
  }

  return {
    baseUrl: root,
    get: <T>(path: string) => send<T>("GET", path),
    post: <T>(path: string, body?: unknown) => send<T>("POST", path, body),
    stream: openStream,
  };
}

/**
 * Reads one server-sent-event frame.
 *
 * A frame is a set of `field: value` lines. `event` names the frame and `data` carries it; a
 * comment line (a line starting with `:`) is ignored, as the format says it should be. A frame with
 * no data is not an event, so it is skipped.
 */
function readFrame(frame: string): StreamEvent | null {
  let event = "message";
  const data: string[] = [];

  for (const line of frame.split("\n")) {
    if (line === "" || line.startsWith(":")) {
      continue;
    }
    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    let value = separator === -1 ? "" : line.slice(separator + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    if (field === "event") {
      event = value;
    } else if (field === "data") {
      data.push(value);
    }
  }

  if (data.length === 0) {
    return null;
  }
  return { event, data: data.join("\n") };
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
