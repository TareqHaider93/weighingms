import { AppError } from "@weighingms/shared";
import type { Logger } from "pino";

import type { Clock } from "./auth-service";
import type { OperatorRepository } from "./operator-repository";
import type { PinHasher } from "./pin-hasher";

export interface SupervisorAuthorizerDependencies {
  operators: OperatorRepository;
  hasher: PinHasher;
  clock: Clock;
  /** Refused attempts are logged here, without the PIN. */
  logger?: Logger;
}

/** Who authorised the action and when. Nothing in it can be used to authorise another action. */
export interface SupervisorAuthorization {
  supervisorId: string;
  name: string;
  authorizedAt: Date;
}

export interface SupervisorAuthorizer {
  /**
   * Checks a supervisor's badge and PIN for one action. This is a PIN check, not a session: it keeps nothing, so the
   * next privileged action has to call it again with the PIN. Every refusal is the same `403`.
   */
  authorizeSupervisor(
    badgeId: string,
    pin: string,
  ): Promise<SupervisorAuthorization>;
}

type RefusalReason =
  | "unknown badge"
  | "inactive"
  | "not a supervisor"
  | "wrong PIN";

function refused(): AppError {
  // 403, not 401: the person is signed in at the station, so the screen must not treat this as an expired session.
  return new AppError(
    "SUPERVISOR_AUTHORIZATION_REFUSED",
    "Supervisor badge or PIN is not valid",
    { status: 403 },
  );
}

export function createSupervisorAuthorizer({
  operators,
  hasher,
  clock,
  logger,
}: SupervisorAuthorizerDependencies): SupervisorAuthorizer {
  // A real hash to compare against when the badge is unknown, so that case takes as long as a wrong PIN.
  let timingHash: Promise<string> | undefined;
  const hashForUnknownBadge = (): Promise<string> => {
    timingHash ??= hasher.hash("timing-equaliser");
    return timingHash;
  };

  return {
    async authorizeSupervisor(badgeId, pin) {
      const operator = await operators.findByBadgeId(badgeId);
      const stored = operator?.pinHash ?? (await hashForUnknownBadge());
      const pinMatches = await hasher.verify(pin, stored);

      let reason: RefusalReason | undefined;
      if (!operator) {
        reason = "unknown badge";
      } else if (!pinMatches) {
        reason = "wrong PIN";
      } else if (!operator.active) {
        reason = "inactive";
      } else if (operator.role !== "SUPERVISOR") {
        reason = "not a supervisor";
      }

      if (!operator || reason !== undefined) {
        // The reason stays in the log; the caller always gets the same refusal. Never log the PIN.
        logger?.warn({ badgeId, reason }, "supervisor authorization refused");
        throw refused();
      }

      return {
        supervisorId: operator.operatorId,
        name: operator.name,
        authorizedAt: clock.now(),
      };
    },
  };
}
