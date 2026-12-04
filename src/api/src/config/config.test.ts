import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { loadConfig } from "./config";

const DATABASE_URL =
  "mongodb://localhost:27017/weighingms?replicaSet=rs0&directConnection=true";

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof AppError) {
      expect(error.code).toBe("CONFIG_INVALID");
      return error.details["problems"] as string[];
    }
    throw error;
  }
  throw new Error("expected loadConfig to throw");
}

describe("loadConfig", () => {
  it("applies defaults when only the database URL is set", () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      nodeEnv: "development",
      logLevel: "info",
      apiPort: 4000,
      dummyPort: 4100,
      sessionTtlMinutes: 480,
      databaseUrl: DATABASE_URL,
      orgatexBaseUrl: "http://localhost:4100",
      scaleBaseUrl: "http://localhost:4100",
      printerBaseUrl: "http://localhost:4100",
      scannerBaseUrl: "http://localhost:4100",
      stationTimeZone: "Asia/Dhaka",
    });
  });

  it("reads every value from the environment", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      LOG_LEVEL: "warn",
      API_PORT: "5000",
      DUMMY_SERVICES_PORT: "5100",
      SESSION_TTL_MINUTES: "60",
      ORGTEX_BASE_URL: "https://orgatex.example.com",
      SCALE_BASE_URL: "http://scale.local:9200",
      PRINTER_BASE_URL: "https://printer.example.com",
      SCANNER_BASE_URL: "https://scanner.example.com",
      STATION_TIME_ZONE: "Europe/London",
      DATABASE_URL,
    });

    expect(config).toEqual({
      nodeEnv: "production",
      logLevel: "warn",
      apiPort: 5000,
      dummyPort: 5100,
      sessionTtlMinutes: 60,
      databaseUrl: DATABASE_URL,
      orgatexBaseUrl: "https://orgatex.example.com",
      scaleBaseUrl: "http://scale.local:9200",
      printerBaseUrl: "https://printer.example.com",
      scannerBaseUrl: "https://scanner.example.com",
      stationTimeZone: "Europe/London",
    });
  });

  it("rejects a time zone the platform does not know", () => {
    expect(
      problemsOf({ DATABASE_URL, STATION_TIME_ZONE: "Mars/Olympus" }),
    ).toEqual([expect.stringContaining("STATION_TIME_ZONE")]);
  });

  it("rejects a blank time zone", () => {
    expect(problemsOf({ DATABASE_URL, STATION_TIME_ZONE: "   " })).toEqual([
      expect.stringContaining("STATION_TIME_ZONE"),
    ]);
  });

  it("removes a trailing slash from the OrgaTEX base URL", () => {
    expect(
      loadConfig({
        DATABASE_URL,
        ORGTEX_BASE_URL: "https://orgatex.example.com/",
      }).orgatexBaseUrl,
    ).toBe("https://orgatex.example.com");
  });

  it("removes a trailing slash from the printer base URL", () => {
    expect(
      loadConfig({
        DATABASE_URL,
        PRINTER_BASE_URL: "https://printer.example.com/",
      }).printerBaseUrl,
    ).toBe("https://printer.example.com");
  });

  it("removes a trailing slash from the scale base URL", () => {
    expect(
      loadConfig({
        DATABASE_URL,
        SCALE_BASE_URL: "http://scale.local:9200/",
      }).scaleBaseUrl,
    ).toBe("http://scale.local:9200");
  });

  it("removes a trailing slash from the scanner base URL", () => {
    expect(
      loadConfig({
        DATABASE_URL,
        SCANNER_BASE_URL: "https://scanner.example.com/",
      }).scannerBaseUrl,
    ).toBe("https://scanner.example.com");
  });

  it.each(["", "   ", "not a url", "ftp://scale.local"])(
    "rejects the scale base URL %j",
    (value) => {
      expect(problemsOf({ DATABASE_URL, SCALE_BASE_URL: value })).toEqual([
        expect.stringContaining("SCALE_BASE_URL"),
      ]);
    },
  );

  it.each(["", "   ", "not a url", "ftp://orgatex.example.com"])(
    "rejects the OrgaTEX base URL %j",
    (value) => {
      expect(problemsOf({ DATABASE_URL, ORGTEX_BASE_URL: value })).toEqual([
        expect.stringContaining("ORGTEX_BASE_URL"),
      ]);
    },
  );

  it.each(["", "   ", "not a url", "ftp://printer.example.com"])(
    "rejects the printer base URL %j",
    (value) => {
      expect(problemsOf({ DATABASE_URL, PRINTER_BASE_URL: value })).toEqual([
        expect.stringContaining("PRINTER_BASE_URL"),
      ]);
    },
  );

  it.each(["0", "-5", "abc", "1.5", "", "100000"])(
    "rejects the session lifetime %j",
    (value) => {
      expect(problemsOf({ DATABASE_URL, SESSION_TTL_MINUTES: value })).toEqual([
        expect.stringContaining("SESSION_TTL_MINUTES"),
      ]);
    },
  );

  it("rejects a missing database URL with a CONFIG_INVALID error", () => {
    expect(() => loadConfig({})).toThrow(AppError);
    expect(problemsOf({})).toEqual([expect.stringContaining("DATABASE_URL")]);
  });

  it("rejects a blank database URL", () => {
    expect(problemsOf({ DATABASE_URL: "   " })).toEqual([
      expect.stringContaining("DATABASE_URL"),
    ]);
  });

  it.each(["0", "70000", "abc", "40.5", ""])(
    "rejects the port value %j",
    (value) => {
      expect(problemsOf({ DATABASE_URL, API_PORT: value })).toEqual([
        expect.stringContaining("API_PORT"),
      ]);
    },
  );

  it("rejects an unknown log level and an unknown NODE_ENV", () => {
    const problems = problemsOf({
      DATABASE_URL,
      LOG_LEVEL: "loud",
      NODE_ENV: "staging",
    });

    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).toContain("LOG_LEVEL");
    expect(problems.join(" ")).toContain("NODE_ENV");
  });

  it("reports every problem at once", () => {
    const problems = problemsOf({
      API_PORT: "x",
      DUMMY_SERVICES_PORT: "y",
    });

    expect(problems).toHaveLength(3);
  });

  it("never puts the database URL value in the error", () => {
    try {
      loadConfig({
        DATABASE_URL: "mongodb://user:secret@host/db",
        API_PORT: "bad",
      });
    } catch (error) {
      expect(
        JSON.stringify(error instanceof AppError ? error.toResponse() : error),
      ).not.toContain("secret");
    }
  });
});
