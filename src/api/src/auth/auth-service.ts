import { randomUUID } from "node:crypto";

import { AppError } from "@weighingms/shared";

import type { Operator, Principal } from "./operator";
import type { OperatorRepository } from "./operator-repository";
import type { PinHasher } from "./pin-hasher";
import { createSessionToken, hashSessionToken } from "./session-token";
import type { SessionRepository } from "./session-repository";

export interface Clock {
  now(): Date;
}

export interface AuthServiceDependencies {
  operators: OperatorRepository;
  sessions: SessionRepository;
  hasher: PinHasher;
  clock: Clock;
  /** Absolute session lifetime. */
  sessionTtlMinutes: number;
}

export interface SignInResult {
  token: string;
  expiresAt: Date;
  operator: Pick<Operator, "operatorId" | "name" | "role">;
}

export interface AuthService {
  signIn(badgeId: string, pin: string): Promise<SignInResult>;
  authenticate(token: string): Promise<Principal>;
  signOut(token: string): Promise<void>;
}

function invalidCredentials(): AppError {
  return new AppError("INVALID_CREDENTIALS", "Badge or PIN is not valid", {
    status: 401,
  });
}

function unauthenticated(): AppError {
  return new AppError("UNAUTHENTICATED", "Sign in required", { status: 401 });
}

export function createAuthService({
  operators,
  sessions,
  hasher,
  clock,
  sessionTtlMinutes,
}: AuthServiceDependencies): AuthService {
  // A real hash to compare against when the badge is unknown, so that case takes as long as a wrong PIN.
  let timingHash: Promise<string> | undefined;
  const hashForUnknownBadge = (): Promise<string> => {
    timingHash ??= hasher.hash("timing-equaliser");
    return timingHash;
  };

  return {
    async signIn(badgeId, pin) {
      const operator = await operators.findByBadgeId(badgeId);
      const stored = operator?.pinHash ?? (await hashForUnknownBadge());
      const pinMatches = await hasher.verify(pin, stored);

      if (!operator?.active || !pinMatches) {
        throw invalidCredentials();
      }

      const { token, tokenHash } = createSessionToken();
      const issuedAt = clock.now();
      const expiresAt = new Date(
        issuedAt.getTime() + sessionTtlMinutes * 60_000,
      );
      await sessions.create({
        sessionId: randomUUID(),
        tokenHash,
        operatorId: operator.operatorId,
        issuedAt,
        expiresAt,
        revoked: false,
      });

      return {
        token,
        expiresAt,
        operator: {
          operatorId: operator.operatorId,
          name: operator.name,
          role: operator.role,
        },
      };
    },

    async authenticate(token) {
      const session = await sessions.findByTokenHash(hashSessionToken(token));
      if (!session || session.revoked || session.expiresAt <= clock.now()) {
        throw unauthenticated();
      }
      const operator = await operators.findById(session.operatorId);
      if (!operator?.active) {
        throw unauthenticated();
      }
      return {
        operatorId: operator.operatorId,
        name: operator.name,
        role: operator.role,
        sessionId: session.sessionId,
      };
    },

    async signOut(token) {
      const session = await sessions.findByTokenHash(hashSessionToken(token));
      if (session && !session.revoked) {
        await sessions.revoke(session.sessionId);
      }
    },
  };
}
