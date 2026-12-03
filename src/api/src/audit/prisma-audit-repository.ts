import type { AppPrismaClient } from "../persistence/prisma-client";
import type { AuditDetail, AuditEvent, AuditEventType } from "./audit-event";
import type { AuditQuery, AuditRepository } from "./audit-repository";

interface AuditEventRow {
  id: string;
  type: AuditEventType;
  actorId: string;
  sessionId: string | null;
  detail: unknown;
  occurredAt: Date;
}

function toAuditEvent(row: AuditEventRow): AuditEvent {
  return {
    eventId: row.id,
    type: row.type,
    actorId: row.actorId,
    ...(row.sessionId === null ? {} : { sessionId: row.sessionId }),
    detail: row.detail as AuditDetail,
    occurredAt: row.occurredAt,
  };
}

/**
 * Stores audit events in MongoDB through Prisma. It only creates and reads. `AuditEvent` is also a protected model,
 * so the client refuses update and delete even if code were added to attempt them. Covered by the Docker-based tests.
 */
export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async append(event: AuditEvent): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        id: event.eventId,
        type: event.type,
        actorId: event.actorId,
        sessionId: event.sessionId ?? null,
        detail: event.detail,
        occurredAt: event.occurredAt,
      },
    });
  }

  async query({ type, from, to, limit }: AuditQuery): Promise<AuditEvent[]> {
    const rows = await this.prisma.auditEvent.findMany({
      where: {
        ...(type === undefined ? {} : { type }),
        ...(from === undefined && to === undefined
          ? {}
          : {
              occurredAt: {
                ...(from === undefined ? {} : { gte: from }),
                ...(to === undefined ? {} : { lt: to }),
              },
            }),
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map(toAuditEvent);
  }
}
