import { AppError } from "@weighingms/shared";
import { describe, expect, it, vi } from "vitest";

import { createAuthService } from "./auth-service";
import type { Operator } from "./operator";
import { createPinHasher } from "./pin-hasher";
import { hashSessionToken } from "./session-token";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "./testing/in-memory-repositories";

const START = new Date("2026-12-01T08:00:00.000Z");
const TTL_MINUTES = 480;

async function build() {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  const sessions = new InMemorySessionRepository();
  const clock = new TestClock(START);

  const base: Omit<Operator, "operatorId" | "name" | "badgeId" | "pinHash"> = {
    role: "OPERATOR",
    active: true,
  };
  await operators.save({
    ...base,
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    pinHash: await hasher.hash("4821"),
  });
  await operators.save({
    ...base,
    operatorId: "op-2",
    name: "Inactive Person",
    badgeId: "B-1002",
    pinHash: await hasher.hash("4821"),
    active: false,
  });

  const service = createAuthService({
    operators,
    sessions,
    hasher,
    clock,
    sessionTtlMinutes: TTL_MINUTES,
  });
  return { service, operators, sessions, clock, hasher };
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

describe("sign in", () => {
  it("issues a session for a valid badge and PIN and returns the operator's name", async () => {
    const { service, sessions } = await build();

    const result = await service.signIn("B-1001", "4821");

    expect(result.operator).toEqual({
      operatorId: "op-1",
      name: "R. Karim",
      role: "OPERATOR",
    });
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.expiresAt).toEqual(
      new Date(START.getTime() + TTL_MINUTES * 60_000),
    );
    expect(sessions.all()).toHaveLength(1);
  });

  it("stores only a hash of the token, never the token", async () => {
    const { service, sessions } = await build();

    const { token } = await service.signIn("B-1001", "4821");

    const stored = sessions.all()[0];
    expect(stored?.tokenHash).toBe(hashSessionToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("never returns the PIN hash", async () => {
    const { service } = await build();

    const result = await service.signIn("B-1001", "4821");

    expect(JSON.stringify(result)).not.toContain("pinHash");
    expect(JSON.stringify(result)).not.toContain("scrypt$");
  });

  it("refuses a wrong PIN and creates no session", async () => {
    const { service, sessions } = await build();

    const error = await failureOf(service.signIn("B-1001", "0000"));

    expect(error.code).toBe("INVALID_CREDENTIALS");
    expect(error.status).toBe(401);
    expect(sessions.all()).toHaveLength(0);
  });

  it("gives the same refusal for an unknown badge, a wrong PIN and an inactive operator", async () => {
    const { service } = await build();

    const wrongPin = await failureOf(service.signIn("B-1001", "0000"));
    const unknownBadge = await failureOf(service.signIn("B-9999", "4821"));
    const inactive = await failureOf(service.signIn("B-1002", "4821"));

    for (const error of [unknownBadge, inactive]) {
      expect(error.toResponse()).toEqual(wrongPin.toResponse());
    }
  });

  it("checks a PIN hash even for an unknown badge so timing does not reveal it", async () => {
    const { service, hasher } = await build();
    const verify = vi.spyOn(hasher, "verify");

    await failureOf(service.signIn("B-9999", "4821"));

    expect(verify).toHaveBeenCalledTimes(1);
  });
});

describe("authenticate", () => {
  it("returns who the session belongs to", async () => {
    const { service } = await build();
    const { token } = await service.signIn("B-1001", "4821");

    const principal = await service.authenticate(token);

    expect(principal).toMatchObject({
      operatorId: "op-1",
      name: "R. Karim",
      role: "OPERATOR",
    });
    expect(principal.sessionId).toEqual(expect.any(String));
  });

  it("refuses a token that was never issued", async () => {
    const { service } = await build();

    const error = await failureOf(service.authenticate("not-a-real-token"));

    expect(error.code).toBe("UNAUTHENTICATED");
    expect(error.status).toBe(401);
  });

  it("refuses an expired session, including exactly at the expiry time", async () => {
    const { service, clock } = await build();
    const { token } = await service.signIn("B-1001", "4821");

    clock.advanceMinutes(TTL_MINUTES - 1);
    await expect(service.authenticate(token)).resolves.toBeDefined();

    clock.advanceMinutes(1);
    const error = await failureOf(service.authenticate(token));
    expect(error.code).toBe("UNAUTHENTICATED");
  });

  it("refuses a token after sign-out", async () => {
    const { service } = await build();
    const { token } = await service.signIn("B-1001", "4821");

    await service.signOut(token);

    const error = await failureOf(service.authenticate(token));
    expect(error.code).toBe("UNAUTHENTICATED");
  });

  it("refuses the session of an operator who has been deactivated", async () => {
    const { service, operators } = await build();
    const { token } = await service.signIn("B-1001", "4821");
    const operator = await operators.findById("op-1");
    await operators.save({ ...(operator as Operator), active: false });

    const error = await failureOf(service.authenticate(token));

    expect(error.code).toBe("UNAUTHENTICATED");
  });

  it("refuses the session of an operator who no longer exists", async () => {
    const { service, sessions } = await build();
    const { token } = await service.signIn("B-1001", "4821");
    const existing = sessions.all()[0] as NonNullable<
      ReturnType<typeof sessions.all>[number]
    >;
    await sessions.create({
      ...existing,
      sessionId: "orphan",
      operatorId: "gone",
      tokenHash: hashSessionToken("orphan-token"),
    });

    const error = await failureOf(service.authenticate("orphan-token"));

    expect(error.code).toBe("UNAUTHENTICATED");
    expect(token).toBeDefined();
  });
});

describe("sign out", () => {
  it("does nothing for a token that does not exist", async () => {
    const { service } = await build();

    await expect(service.signOut("unknown-token")).resolves.toBeUndefined();
  });

  it("can be repeated safely", async () => {
    const { service } = await build();
    const { token } = await service.signIn("B-1001", "4821");

    await service.signOut(token);

    await expect(service.signOut(token)).resolves.toBeUndefined();
  });
});
