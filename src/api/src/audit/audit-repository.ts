import type { AuditEvent, AuditEventType } from "./audit-event";

export interface AuditQuery {
  type?: AuditEventType;
  /** Events at or after this time. */
  from?: Date;
  /** Events before this time. */
  to?: Date;
  limit: number;
}

/**
 * The persistence boundary for audit events. It can only append and read: there is deliberately no update or delete,
 * so an event can never be changed through this interface.
 */
export interface AuditRepository {
  append(event: AuditEvent): Promise<void>;
  /** Newest first. */
  query(query: AuditQuery): Promise<AuditEvent[]>;
}
