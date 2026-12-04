import { ApiError, type ApiClient } from "../api/api-client";

/**
 * The test doubles the web tests use.
 *
 * Nothing in the tests waits: the clock is moved by hand and the timer is fired by hand, so the
 * five-second rule is proved exactly rather than approximately, and no test can be flaky because
 * of how fast the machine is.
 */

/** A clock the test moves by hand. */
export interface FakeClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
  /** Moves the clock to an instant. */
  set(ms: number): void;
  /** Moves the clock forward. */
  advance(ms: number): void;
}

/** Builds a clock pinned at an instant. */
export function createFakeClock(startMs = 0): FakeClock {
  let current = startMs;
  return {
    now: () => current,
    set(ms) {
      current = ms;
    },
    advance(ms) {
      current += ms;
    },
  };
}

/**
 * A timer the test fires by hand.
 *
 * The callback is kept rather than run on a real interval, so a test can say "the two seconds
 * passed" without waiting two seconds.
 */
export interface FakeTimer {
  /** Runs the callback every `intervalMs`. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
  /** Fires the callback once, as if the interval had elapsed. */
  tick(): void;
  /** How many times the callback has been fired. */
  readonly ticks: number;
  /** Whether a timer is running. */
  readonly isRunning: boolean;
}

/** Builds a timer that only moves when the test says so. */
export function createFakeTimer(): FakeTimer {
  let callback: (() => void) | null = null;
  let intervalMs = 0;
  let ticks = 0;
  let running = false;

  return {
    start(next, interval) {
      callback = next;
      intervalMs = interval;
      running = true;
      return { intervalMs };
    },
    stop() {
      callback = null;
      running = false;
    },
    tick() {
      if (callback === null) {
        return;
      }
      ticks += 1;
      callback();
    },
    get ticks() {
      return ticks;
    },
    get isRunning() {
      return running;
    },
  };
}

/** One answer the fake API gives. */
export interface FakeRoute {
  /** The path the answer is for, e.g. `/auth/sign-in`. */
  readonly path: string;
  /** The method the answer is for. */
  readonly method: "GET" | "POST";
  /** The answer, as JSON. */
  readonly body?: unknown;
  /** The status the answer carries. */
  readonly status?: number;
  /** The error the answer carries, when it is a failure. */
  readonly error?: {
    readonly code: string;
    readonly message: string;
    /** The details the error carries. The API's refusal puts its reason here. */
    readonly details?: Record<string, unknown>;
    /** Whether the station could not be reached at all. */
    readonly isUnreachable?: boolean;
  };
}

/** The fake API client, and the calls it was asked to make. */
export interface FakeApiClient extends ApiClient {
  /** Every call, in the order it was made. */
  readonly calls: readonly {
    readonly method: string;
    readonly path: string;
    readonly body?: unknown;
  }[];
  /** Adds or replaces the answer for a path. */
  readonly answer: (route: FakeRoute) => void;
  /** How many times a path was called. */
  readonly countOf: (path: string) => number;
}

/**
 * Builds an API client that answers from a list of routes.
 *
 * A route that is not in the list answers 404, so a test that forgets to stub a call fails loudly
 * rather than hanging.
 */
export function createFakeApiClient(
  routes: readonly FakeRoute[] = [],
  baseUrl = "http://station.test",
): FakeApiClient {
  const table = new Map<string, FakeRoute>();
  const calls: { method: string; path: string; body?: unknown }[] = [];

  for (const route of routes) {
    table.set(`${route.method} ${route.path}`, route);
  }

  return {
    baseUrl,
    calls,
    answer(route) {
      table.set(`${route.method} ${route.path}`, route);
    },
    countOf(path) {
      return calls.filter((call) => call.path === path).length;
    },
    async get<T>(path: string): Promise<T> {
      calls.push({ method: "GET", path });
      return answerFor<T>(table.get(`GET ${path}`), "GET", path);
    },
    async post<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body });
      return answerFor<T>(table.get(`POST ${path}`), "POST", path);
    },
  };
}

/**
 * Turns a stubbed route into the answer the client gives.
 *
 * A route the test did not stub is a failure with a loud message: a test that forgets a call
 * should say so rather than hang or quietly answer `undefined`.
 */
function answerFor<T>(
  route: FakeRoute | undefined,
  method: string,
  path: string,
): T {
  if (route === undefined) {
    throw new Error(`The test did not stub ${method} ${path}`);
  }
  if (route.error !== undefined) {
    // The error is a **real** `ApiError`, with the same fields the production client sets. A test
    // that threw a plain `Error` with a `code` property would pass while the production code path
    // failed, because the flow checks `error instanceof ApiError` and reads `details` and
    // `isUnreachable`.
    throw new ApiError(route.error.code, route.error.message, {
      status: route.status ?? 400,
      ...(route.error.details === undefined
        ? {}
        : { details: route.error.details }),
      ...(route.error.isUnreachable === undefined
        ? {}
        : { isUnreachable: route.error.isUnreachable }),
    });
  }
  return route.body as T;
}
