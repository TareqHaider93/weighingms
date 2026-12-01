/** A stored session. Only the hash of the token is kept, never the token itself. */
export interface SessionRecord {
  sessionId: string;
  tokenHash: string;
  operatorId: string;
  issuedAt: Date;
  expiresAt: Date;
  revoked: boolean;
}

/** The persistence boundary for sessions. */
export interface SessionRepository {
  create(session: SessionRecord): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  revoke(sessionId: string): Promise<void>;
}
