import { randomUUID } from "node:crypto";

import { AppError } from "@weighingms/shared";

import type { Clock } from "../auth/auth-service";
import {
  type AuditDetail,
  type AuditEvent,
  type AuditEventType,
  isAuditEventType,
} from "./audit-event";
import type { AuditRepository } from "./audit-repository";

export const DEFAULT_QUERY_LIMIT = 100;
export const MAX_QUERY_LIMIT = 500;
export const MAX_DETAIL_BYTES = 8 * 1024;

/** Keys that end like this look like a PIN, a token or another credential. */
const SECRET_KEY_PATTERN = /(pin|pinhash|token|password|authorization)$/;

export interface RecordAuditEventInput {
  type: AuditEventType;
  actorId: string;
  sessionId?: string;
  detail: AuditDetail;
}

export interface AuditFilter {
  type?: AuditEventType;
  /** Events at or after this time. */
  from?: Date;
  /** Events before this time. */
  to?: Date;
  /** Defaults to `DEFAULT_QUERY_LIMIT`; at most `MAX_QUERY_LIMIT`. */
  limit?: number;
}

export interface AuditService {
  /**
   * Stores one event. It fails with 503 when the event cannot be written: callers must await it before they complete
   * the action, so that an action never happens without its event.
   */
  record(input: RecordAuditEventInput): Promise<AuditEvent>;
  /** Newest first. */
  query(filter: AuditFilter): Promise<AuditEvent[]>;
}

export interface AuditServiceDependencies {
  repository: AuditRepository;
  clock: Clock;
}

function invalidEvent(message: string): AppError {
  return new AppError("AUDIT_EVENT_INVALID", message, { status: 400 });
}

function invalidQuery(message: string): AppError {
  return new AppError("AUDIT_QUERY_INVALID", message, { status: 400 });
}

function hasSecretKey(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasSecretKey);
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(
      ([key, inner]) =>
        SECRET_KEY_PATTERN.test(key.toLowerCase().replace(/[^a-z0-9]/g, "")) ||
        hasSecretKey(inner),
    );
  }
  return false;
}

/** Checks the detail and returns a private JSON copy of it. */
function checkedDetail(detail: unknown): AuditDetail {
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    throw invalidEvent("The event detail must be a JSON object");
  }
  let json: string;
  try {
    json = JSON.stringify(detail);
  } catch {
    throw invalidEvent("The event detail must be valid JSON");
  }
  if (Buffer.byteLength(json, "utf8") > MAX_DETAIL_BYTES) {
    throw invalidEvent(
      `The event detail is larger than ${MAX_DETAIL_BYTES.toString()} bytes`,
    );
  }
  const copy = JSON.parse(json) as AuditDetail;
  if (hasSecretKey(copy)) {
    throw invalidEvent("The event detail must not contain a PIN or a token");
  }
  return copy;
}

function checkedFilter(filter: AuditFilter): {
  type?: AuditEventType;
  from?: Date;
  to?: Date;
  limit: number;
} {
  const { type, from, to, limit = DEFAULT_QUERY_LIMIT } = filter;
  if (type !== undefined && !isAuditEventType(type)) {
    throw invalidQuery("The event type is not known");
  }
  for (const date of [from, to]) {
    if (date !== undefined && Number.isNaN(date.getTime())) {
      throw invalidQuery("The dates must be valid");
    }
  }
  if (from !== undefined && to !== undefined && from > to) {
    throw invalidQuery("The range must not end before it starts");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_QUERY_LIMIT) {
    throw invalidQuery(
      `The limit must be a whole number from 1 to ${MAX_QUERY_LIMIT.toString()}`,
    );
  }
  return {
    ...(type === undefined ? {} : { type }),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    limit,
  };
}

export function createAuditService({
  repository,
  clock,
}: AuditServiceDependencies): AuditService {
  return {
    async record({ type, actorId, sessionId, detail }) {
      if (!isAuditEventType(type)) {
        throw invalidEvent("The event type is not known");
      }
      if (actorId.trim() === "") {
        throw invalidEvent("The event needs an actor");
      }

      const event: AuditEvent = {
        eventId: randomUUID(),
        type,
        actorId,
        ...(sessionId === undefined ? {} : { sessionId }),
        detail: checkedDetail(detail),
        occurredAt: clock.now(),
      };

      try {
        await repository.append(event);
      } catch (cause) {
        throw new AppError(
          "AUDIT_WRITE_FAILED",
          "The audit event could not be written",
          { status: 503, cause },
        );
      }
      return event;
    },

    async query(filter) {
      const checked = checkedFilter(filter);
      return await repository.query(checked);
    },
  };
}
