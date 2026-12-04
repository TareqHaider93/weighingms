import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import type { OrgatexStatusPort } from "../orgatex/orgatex-status-port";
import type { PrinterPort } from "../printer/printer-port";
import type { ScalePort } from "../scales/scale-port";
import type { ScannerPort } from "../scanner/scanner-port";

import { createDeviceStatusService } from "./device-status-service";
import type { StatusClock, StatusTimer } from "./device-status-service";

/** A timer the test drives by hand: the refresh runs only when the test says so. */
class TestTimer implements StatusTimer {
  private callback: (() => void) | undefined;

  start(callback: () => void, intervalMs: number): unknown {
    this.callback = callback;
    void intervalMs;
    return Symbol("handle");
  }

  stop(handle: unknown): void {
    this.callback = undefined;
    void handle;
  }

  /** Runs one refresh and lets the answers come back. */
  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
}

async function build() {
  const clock: StatusClock = {
    now: () => Date.parse("2026-12-04T08:00:00.000Z"),
  };
  const timer = new TestTimer();

  const scale: ScalePort = {
    async listScales() {
      return [];
    },
    async getWeight() {
      throw new Error("not used here");
    },
    async tare() {
      throw new Error("not used here");
    },
    async getStatus(scaleId: string) {
      return {
        scaleId,
        isConnected: true,
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      };
    },
  };
  const scanner: ScannerPort = {
    async listScans() {
      return [];
    },
    async isAvailable() {
      return true;
    },
  };
  const printer: PrinterPort = {
    async print() {
      throw new Error("not used here");
    },
    async isAvailable() {
      return true;
    },
  };
  const orgatex: OrgatexStatusPort = {
    async getAllBatches() {
      return [];
    },
    async getReleasedBatches() {
      return [];
    },
    async getRecipe() {
      throw new Error("not used here");
    },
    async checkLink() {
      return new Date(clock.now());
    },
  };

  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-04T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });
  const devices = createDeviceStatusService({
    scale,
    scanner,
    printer,
    orgatex,
    clock,
    timer,
  });
  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    devices,
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return { app, devices, timer, authorization: `Bearer ${token}` };
}

describe("the device status route", () => {
  it("answers with the five indicators of the strip", async () => {
    const { app, authorization, devices } = await build();
    await devices.refresh();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.devices).toHaveLength(5);
    expect(
      response.body.devices.map(
        (entry: { deviceId: string }) => entry.deviceId,
      ),
    ).toEqual(["precision", "heavy-duty", "scanner", "printer", "orgatex"]);
  });

  it("names the indicators the way the mockup names them", async () => {
    const { app, authorization, devices } = await build();
    await devices.refresh();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    expect(
      response.body.devices.map((entry: { label: string }) => entry.label),
    ).toEqual(["Scale 3 kg", "Scale 32 kg", "Scanner", "Printer", "OrgaTEX"]);
  });

  it("shows all five as ready when everything works", async () => {
    const { app, authorization, devices } = await build();
    await devices.refresh();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    for (const device of response.body.devices as { state: string }[]) {
      expect(device.state).toBe("READY");
    }
  });

  it("shows the OrgaTEX link time", async () => {
    const { app, authorization, devices } = await build();
    await devices.refresh();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    expect(response.body.orgatexLinkAt).toBe("2026-12-04T08:00:00.000Z");
  });

  it("shows a thing that has never answered as unknown", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    for (const device of response.body.devices as { state: string }[]) {
      expect(device.state).toBe("UNKNOWN");
    }
  });

  it("says when the snapshot was taken", async () => {
    const { app, authorization, devices } = await build();
    await devices.refresh();

    const response = await request(app)
      .get("/devices/status")
      .set("Authorization", authorization);

    expect(response.body.readAt).toBe("2026-12-04T08:00:00.000Z");
  });

  it("answers 401 without a signed-in operator", async () => {
    const { app } = await build();

    const response = await request(app).get("/devices/status");

    expect(response.status).toBe(401);
  });
});

describe("createApp without the device status service", () => {
  it("does not expose the device routes", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/devices/status");

    expect(response.status).toBe(404);
  });
});
