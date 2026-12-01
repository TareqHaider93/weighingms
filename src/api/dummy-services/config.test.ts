import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { loadDummyConfig } from "./config";

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadDummyConfig(env);
  } catch (error) {
    if (error instanceof AppError) {
      expect(error.code).toBe("CONFIG_INVALID");
      return error.details["problems"] as string[];
    }
    throw error;
  }
  throw new Error("expected loadDummyConfig to throw");
}

describe("loadDummyConfig", () => {
  it("applies the defaults and needs no database", () => {
    expect(loadDummyConfig({})).toEqual({
      nodeEnv: "development",
      logLevel: "info",
      port: 4100,
    });
  });

  it("reads every value from the environment", () => {
    expect(
      loadDummyConfig({
        NODE_ENV: "production",
        LOG_LEVEL: "warn",
        DUMMY_SERVICES_PORT: "5100",
      }),
    ).toEqual({ nodeEnv: "production", logLevel: "warn", port: 5100 });
  });

  it.each(["0", "70000", "abc", "1.5", ""])(
    "rejects the port %j",
    (value) => {
      expect(problemsOf({ DUMMY_SERVICES_PORT: value })).toEqual([
        expect.stringContaining("DUMMY_SERVICES_PORT"),
      ]);
    },
  );

  it("reports every problem at once without echoing the values", () => {
    const problems = problemsOf({
      NODE_ENV: "staging",
      LOG_LEVEL: "loud",
      DUMMY_SERVICES_PORT: "x",
    });

    expect(problems).toHaveLength(3);
    expect(problems.join(" ")).not.toContain("staging");
  });
});
