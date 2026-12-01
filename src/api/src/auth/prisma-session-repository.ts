import type { AppPrismaClient } from "../persistence/prisma-client";
import type { SessionRecord, SessionRepository } from "./session-repository";

/** Stores sessions in MongoDB through Prisma. Covered by the Docker-based tests. */
export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async create(session: SessionRecord): Promise<void> {
    await this.prisma.session.create({
      data: {
        id: session.sessionId,
        tokenHash: session.tokenHash,
        operatorId: session.operatorId,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
        revoked: session.revoked,
      },
    });
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const row = await this.prisma.session.findUnique({ where: { tokenHash } });
    return row
      ? {
          sessionId: row.id,
          tokenHash: row.tokenHash,
          operatorId: row.operatorId,
          issuedAt: row.issuedAt,
          expiresAt: row.expiresAt,
          revoked: row.revoked,
        }
      : null;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { revoked: true },
    });
  }
}
