import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState } from "../state";

function build() {
  const state = createDummyState();
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return createDummyApp({ logger, state });
}

describe("the simulator control page", () => {
  it("is served at its own URL, away from the operator terminal", async () => {
    const response = await request(build()).get("/simulator/");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
  });

  it("offers the scale actions the story names", async () => {
    const response = await request(build()).get("/simulator/");

    expect(response.text).toContain("Dispense");
    expect(response.text).toContain("Overshoot");
    expect(response.text).toContain("Reset");
  });

  it("offers a fault control for each dummy", async () => {
    const response = await request(build()).get("/simulator/");

    expect(response.text).toContain("Inject fault");
    expect(response.text).toContain("Calibration due");
  });

  it("is not served under the operator API's paths", async () => {
    const response = await request(build()).get("/api/simulator/");

    expect(response.status).toBe(404);
  });
});
