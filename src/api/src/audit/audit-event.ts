/** The kinds of privileged or exceptional action that leave an audit event. */
export const AUDIT_EVENT_TYPES = [
  "OVERRIDE",
  "ABANDON",
  "REPRINT",
  "CALIBRATION_BLOCK",
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

export function isAuditEventType(value: unknown): value is AuditEventType {
  return (AUDIT_EVENT_TYPES as readonly unknown[]).includes(value);
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

/** A small JSON object describing the action. It must never contain a PIN or a token. */
export type AuditDetail = { [key: string]: JsonValue };

/** One immutable record of a privileged or exceptional action. */
export interface AuditEvent {
  eventId: string;
  type: AuditEventType;
  /** The operator or supervisor responsible for the action. */
  actorId: string;
  /** The weighing session the action belongs to, when there is one. */
  sessionId?: string;
  detail: AuditDetail;
  occurredAt: Date;
}
