import type { SessionRepository } from "../session-repository";
import type { WeighingSession } from "../weighing-session";

/**
 * Test support: an in-memory stand-in for the Prisma session repository.
 *
 * The sessions are copied on the way in and on the way out, so a test cannot change what the
 * repository holds by holding on to an object it was given.
 */
export class InMemoryWeighingSessionRepository implements SessionRepository {
  private readonly sessions = new Map<string, WeighingSession>();

  findOpenByBatchId(batchId: string): Promise<WeighingSession | null> {
    const found = [...this.sessions.values()]
      .filter(
        (session) => session.batchId === batchId && session.status === "ACTIVE",
      )
      .sort(
        (left, right) =>
          Date.parse(left.startedAt) - Date.parse(right.startedAt) ||
          left.sessionId.localeCompare(right.sessionId),
      )[0];
    return Promise.resolve(found === undefined ? null : copyOf(found));
  }

  findById(sessionId: string): Promise<WeighingSession | null> {
    const found = this.sessions.get(sessionId);
    return Promise.resolve(found === undefined ? null : copyOf(found));
  }

  save(session: WeighingSession): Promise<void> {
    this.sessions.set(session.sessionId, copyOf(session));
    return Promise.resolve();
  }

  /** Every session held, for a test that wants to look at the store itself. */
  all(): WeighingSession[] {
    return [...this.sessions.values()].map(copyOf);
  }
}

function copyOf(session: WeighingSession): WeighingSession {
  return {
    ...session,
    components: session.components.map((component) => ({
      ...component,
      preconditions: {
        identity: { ...component.preconditions.identity },
        lot: { ...component.preconditions.lot },
        container: { ...component.preconditions.container },
      },
      override: component.override === null ? null : { ...component.override },
    })),
    ...(session.measurement === null
      ? { measurement: null }
      : { measurement: { ...session.measurement } }),
  };
}
