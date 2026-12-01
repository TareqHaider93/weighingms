import type { Operator } from "../operator";
import type { OperatorRepository } from "../operator-repository";
import type { SessionRecord, SessionRepository } from "../session-repository";

/** Test support: in-memory stand-ins for the Prisma repositories. */
export class InMemoryOperatorRepository implements OperatorRepository {
  private readonly operators = new Map<string, Operator>();

  findByBadgeId(badgeId: string): Promise<Operator | null> {
    const found = [...this.operators.values()].find(
      (operator) => operator.badgeId === badgeId,
    );
    return Promise.resolve(found ?? null);
  }

  findById(operatorId: string): Promise<Operator | null> {
    return Promise.resolve(this.operators.get(operatorId) ?? null);
  }

  save(operator: Operator): Promise<void> {
    this.operators.set(operator.operatorId, { ...operator });
    return Promise.resolve();
  }

  all(): Operator[] {
    return [...this.operators.values()];
  }
}

export class InMemorySessionRepository implements SessionRepository {
  private readonly sessions = new Map<string, SessionRecord>();

  create(session: SessionRecord): Promise<void> {
    this.sessions.set(session.sessionId, { ...session });
    return Promise.resolve();
  }

  findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const found = [...this.sessions.values()].find(
      (session) => session.tokenHash === tokenHash,
    );
    return Promise.resolve(found ? { ...found } : null);
  }

  revoke(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      this.sessions.set(sessionId, { ...session, revoked: true });
    }
    return Promise.resolve();
  }

  all(): SessionRecord[] {
    return [...this.sessions.values()];
  }
}

/** A clock the test controls. */
export class TestClock {
  constructor(public current: Date) {}

  now(): Date {
    return this.current;
  }

  advanceMinutes(minutes: number): void {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}
