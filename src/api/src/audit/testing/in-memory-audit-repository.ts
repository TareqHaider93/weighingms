import type { AuditEvent } from "../audit-event";
import type { AuditQuery, AuditRepository } from "../audit-repository";

/** Test support: an in-memory stand-in for the Prisma audit repository. */
export class InMemoryAuditRepository implements AuditRepository {
  private readonly events: AuditEvent[] = [];

  append(event: AuditEvent): Promise<void> {
    this.events.push({
      ...event,
      detail: structuredClone(event.detail),
      occurredAt: new Date(event.occurredAt),
    });
    return Promise.resolve();
  }

  query({ type, from, to, limit }: AuditQuery): Promise<AuditEvent[]> {
    const matching = this.events
      .map((event, position) => ({ event, position }))
      .filter(
        ({ event }) =>
          (type === undefined || event.type === type) &&
          (from === undefined || event.occurredAt >= from) &&
          (to === undefined || event.occurredAt < to),
      )
      .sort(
        (a, b) =>
          b.event.occurredAt.getTime() - a.event.occurredAt.getTime() ||
          b.position - a.position,
      )
      .slice(0, limit)
      .map(({ event }) => ({
        ...event,
        detail: structuredClone(event.detail),
      }));
    return Promise.resolve(matching);
  }

  all(): AuditEvent[] {
    return this.events.map((event) => ({ ...event }));
  }
}
