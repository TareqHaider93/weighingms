import { Writable } from "node:stream";

import { AppError } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import { createLogger } from "../logging/logger";
import type { Operator } from "./operator";
import { createPinHasher } from "./pin-hasher";
import { createSupervisorAuthorizer } from "./supervisor-authorization";
import {
  InMemoryOperatorRepository,
  TestClock,
} from "./testing/in-memory-repositories";

const START = new Date("2026-12-01T08:00:00.000Z");

async function build() {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  const clock = new TestClock(START);

  const base: Omit<Operator, "operatorId" | "name" | "badgeId" | "pinHash"> = {
    role: "SUPERVISOR",
    active: true,
  };
  await operators.save({
    ...base,
    operatorId: "sup-1",
    name: "S. Ahmed",
    badgeId: "B-9001",
    pinHash: await hasher.hash("7390"),
  });
  await operators.save({
    ...base,
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
  });
  await operators.save({
    ...base,
    operatorId: "sup-2",
    name: "Former Supervisor",
    badgeId: "B-9002",
    pinHash: await hasher.hash("1357"),
    active: false,
  });

  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  const authorizer = createSupervisorAuthorizer({
    operators,
    hasher,
    clock,
    logger,
  });
  return { authorizer, hasher, clock, logs: () => chunks.join("") };
}

async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("authorizeSupervisor", () => {
  it("returns who authorised and when for a valid supervisor badge and PIN", async () => {
    const { authorizer } = await build();

    const result = await authorizer.authorizeSupervisor("B-9001", "7390");

    expect(result).toEqual({
      supervisorId: "sup-1",
      name: "S. Ahmed",
      authorizedAt: START,
    });
  });

  it("takes the time from the clock at the moment of the check", async () => {
    const { authorizer, clock } = await build();
    clock.advanceMinutes(45);

    const result = await authorizer.authorizeSupervisor("B-9001", "7390");

    expect(result.authorizedAt).toEqual(new Date("2026-12-01T08:45:00.000Z"));
  });

  it("returns nothing that could be reused as a credential", async () => {
    const { authorizer } = await build();

    const result = await authorizer.authorizeSupervisor("B-9001", "7390");

    expect(Object.keys(result).sort()).toEqual([
      "authorizedAt",
      "name",
      "supervisorId",
    ]);
    const text = JSON.stringify(result);
    expect(text).not.toContain("7390");
    expect(text).not.toContain("scrypt$");
  });

  it("needs the PIN again for every action", async () => {
    const { authorizer } = await build();

    await authorizer.authorizeSupervisor("B-9001", "7390");
    const second = await failureOf(
      authorizer.authorizeSupervisor("B-9001", ""),
    );
    const third = await authorizer.authorizeSupervisor("B-9001", "7390");

    expect(second.code).toBe("SUPERVISOR_AUTHORIZATION_REFUSED");
    expect(third.supervisorId).toBe("sup-1");
  });

  it("refuses an operator's own valid PIN", async () => {
    const { authorizer } = await build();

    const error = await failureOf(
      authorizer.authorizeSupervisor("B-1001", "4821"),
    );

    expect(error.code).toBe("SUPERVISOR_AUTHORIZATION_REFUSED");
    expect(error.status).toBe(403);
  });

  it("refuses a wrong PIN", async () => {
    const { authorizer } = await build();

    const error = await failureOf(
      authorizer.authorizeSupervisor("B-9001", "0000"),
    );

    expect(error.code).toBe("SUPERVISOR_AUTHORIZATION_REFUSED");
  });

  it("gives the same refusal for an unknown badge, a wrong PIN, an operator and an inactive supervisor", async () => {
    const { authorizer } = await build();

    const wrongPin = await failureOf(
      authorizer.authorizeSupervisor("B-9001", "0000"),
    );
    const others = await Promise.all([
      failureOf(authorizer.authorizeSupervisor("B-0000", "7390")),
      failureOf(authorizer.authorizeSupervisor("B-1001", "4821")),
      failureOf(authorizer.authorizeSupervisor("B-9002", "1357")),
    ]);

    for (const error of others) {
      expect(error.toResponse()).toEqual(wrongPin.toResponse());
      expect(error.status).toBe(wrongPin.status);
    }
  });

  it("checks a PIN hash even for an unknown badge so timing does not reveal it", async () => {
    const { authorizer, hasher } = await build();
    const verify = vi.spyOn(hasher, "verify");

    await failureOf(authorizer.authorizeSupervisor("B-0000", "7390"));

    expect(verify).toHaveBeenCalledTimes(1);
  });

  it("logs a refused attempt without the PIN", async () => {
    const { authorizer, logs } = await build();

    await failureOf(authorizer.authorizeSupervisor("B-9001", "0246"));
    await failureOf(authorizer.authorizeSupervisor("B-1001", "4821"));
    await failureOf(authorizer.authorizeSupervisor("B-0000", "7390"));

    const text = logs();
    expect(text).toContain("supervisor authorization refused");
    expect(text).toContain("B-9001");
    expect(text).not.toContain("0246");
    expect(text).not.toContain("4821");
    expect(text).not.toContain("7390");
  });

  it("does not log a successful authorisation as a refusal", async () => {
    const { authorizer, logs } = await build();

    await authorizer.authorizeSupervisor("B-9001", "7390");

    expect(logs()).not.toContain("refused");
    expect(logs()).not.toContain("7390");
  });

  it("works without a logger", async () => {
    const { hasher, clock } = await build();
    const operators = new InMemoryOperatorRepository();
    const authorizer = createSupervisorAuthorizer({
      operators,
      hasher,
      clock,
    });

    const error = await failureOf(
      authorizer.authorizeSupervisor("B-9001", "7390"),
    );

    expect(error.code).toBe("SUPERVISOR_AUTHORIZATION_REFUSED");
  });
});
