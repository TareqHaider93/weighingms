import { AppError } from "@weighingms/shared";

export const NODE_ENVIRONMENTS = ["development", "test", "production"] as const;
export const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
] as const;

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * The station's time zone when nothing else is configured.
 *
 * The station is in Bangladesh. It is a default and not a rule: `STATION_TIME_ZONE` overrides it,
 * and the zone is **named** rather than given as an offset because a fixed offset would be wrong
 * across a daylight-saving change.
 */
export const DEFAULT_STATION_TIME_ZONE = "Asia/Dhaka";

export interface AppConfig {
  nodeEnv: NodeEnvironment;
  logLevel: LogLevel;
  apiPort: number;
  dummyPort: number;
  /** Absolute lifetime of an operator session, in minutes. */
  sessionTtlMinutes: number;
  databaseUrl: string;
  /** Base URL of the outside OrgaTEX system. The real one is not on this machine, so it is a URL, not a port. */
  orgatexBaseUrl: string;
  /** Base URL of the scale device side. It is a URL, not a port, because a real scale may not live on this machine. */
  scaleBaseUrl: string;
  /** Base URL of the printer. The real one is not on this machine, so it is a URL, not a port. */
  printerBaseUrl: string;
  /** Base URL of the scanner device side. It is a URL, not a port, because a real scanner may not live on this machine. */
  scannerBaseUrl: string;
  /**
   * The station's own time zone, as the platform names it (`Asia/Dhaka`).
   *
   * The station's **calendar** is what the supervisor's period report speaks in: "the weighings of
   * Tuesday" means Tuesday here, not Tuesday where the server happens to run. The zone is named
   * rather than given as an offset, because a fixed offset would be wrong across a daylight-saving
   * change.
   */
  stationTimeZone: string;
}

type Env = Readonly<Record<string, string | undefined>>;

function parseInteger(
  name: string,
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
  problems: string[],
): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (
    raw.trim() === "" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    problems.push(
      `${name} must be an integer from ${min.toString()} to ${max.toString()}`,
    );
    return fallback;
  }
  return value;
}

export function parsePort(
  name: string,
  raw: string | undefined,
  fallback: number,
  problems: string[],
): number {
  return parseInteger(name, raw, fallback, 1, 65535, problems);
}

export function parseChoice<T extends string>(
  name: string,
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
  problems: string[],
): T {
  if (raw === undefined) {
    return fallback;
  }
  const match = allowed.find((candidate) => candidate === raw);
  if (match === undefined) {
    problems.push(`${name} must be one of: ${allowed.join(", ")}`);
    return fallback;
  }
  return match;
}

/**
 * Reads a base URL. Only http and https are accepted, and a trailing slash is removed so the adapter can join
 * paths without producing a double slash.
 */
export function parseBaseUrl(
  name: string,
  raw: string | undefined,
  fallback: string,
  problems: string[],
): string {
  if (raw === undefined) {
    return fallback;
  }
  const text = raw.trim();
  if (text === "") {
    problems.push(`${name} must be a URL`);
    return fallback;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    problems.push(`${name} must be a URL`);
    return fallback;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    problems.push(`${name} must use http or https`);
    return fallback;
  }
  return text.replace(/\/+$/, "");
}

/**
 * Reads a time zone name.
 *
 * The name is checked against the platform, because a zone the platform does not know would fail
 * later — and later is inside a date calculation, where the failure is harder to read.
 */
function parseTimeZone(
  name: string,
  raw: string | undefined,
  fallback: string,
  problems: string[],
): string {
  if (raw === undefined) {
    return fallback;
  }
  const text = raw.trim();
  if (text === "") {
    problems.push(`${name} must be a time zone name`);
    return fallback;
  }
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: text });
  } catch {
    problems.push(`${name} must be a time zone the platform knows`);
    return fallback;
  }
  return text;
}

/**
 * Reads and validates the process environment. Every problem is reported at once, and a value is never
 * echoed back, because the database URL may contain credentials.
 */
export function loadConfig(env: Env = process.env): AppConfig {
  const problems: string[] = [];

  const nodeEnv = parseChoice(
    "NODE_ENV",
    env["NODE_ENV"],
    NODE_ENVIRONMENTS,
    "development",
    problems,
  );
  const logLevel = parseChoice(
    "LOG_LEVEL",
    env["LOG_LEVEL"],
    LOG_LEVELS,
    "info",
    problems,
  );
  const apiPort = parsePort("API_PORT", env["API_PORT"], 4000, problems);
  const dummyPort = parsePort(
    "DUMMY_SERVICES_PORT",
    env["DUMMY_SERVICES_PORT"],
    4100,
    problems,
  );
  const sessionTtlMinutes = parseInteger(
    "SESSION_TTL_MINUTES",
    env["SESSION_TTL_MINUTES"],
    480,
    1,
    10080,
    problems,
  );

  const databaseUrl = env["DATABASE_URL"]?.trim() ?? "";
  if (databaseUrl === "") {
    problems.push("DATABASE_URL is required");
  }

  const orgatexBaseUrl = parseBaseUrl(
    "ORGTEX_BASE_URL",
    env["ORGTEX_BASE_URL"],
    "http://localhost:4100",
    problems,
  );

  // The scales live on the dummy's address by default, because that is where the training scales
  // are. A real scale would be given its own address and only the adapter would change.
  const scaleBaseUrl = parseBaseUrl(
    "SCALE_BASE_URL",
    env["SCALE_BASE_URL"],
    "http://localhost:4100",
    problems,
  );

  const printerBaseUrl = parseBaseUrl(
    "PRINTER_BASE_URL",
    env["PRINTER_BASE_URL"],
    "http://localhost:4100",
    problems,
  );

  // The scanner lives on the dummy's address by default, because that is where the training
  // scanner is. A real scanner would be given its own address and only the adapter would change.
  const scannerBaseUrl = parseBaseUrl(
    "SCANNER_BASE_URL",
    env["SCANNER_BASE_URL"],
    "http://localhost:4100",
    problems,
  );

  // The station's own calendar. The supervisor's period report speaks in station dates, so the
  // zone is a setting rather than something the server's clock is assumed to have.
  const stationTimeZone = parseTimeZone(
    "STATION_TIME_ZONE",
    env["STATION_TIME_ZONE"],
    DEFAULT_STATION_TIME_ZONE,
    problems,
  );

  if (problems.length > 0) {
    throw new AppError(
      "CONFIG_INVALID",
      "The environment configuration is invalid",
      { details: { problems } },
    );
  }

  return {
    nodeEnv,
    logLevel,
    apiPort,
    dummyPort,
    sessionTtlMinutes,
    databaseUrl,
    orgatexBaseUrl,
    scaleBaseUrl,
    printerBaseUrl,
    scannerBaseUrl,
    stationTimeZone,
  };
}
