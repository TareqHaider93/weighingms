import type { WeighingSession } from "./weighing-session";

/**
 * The persistence boundary for the weighing sessions.
 *
 * The session and its components are read and written together: the components have no life
 * outside their session, so the repository never hands one out on its own. The business logic
 * depends on this interface, never on Prisma, so the storage can change without touching the
 * rules.
 */
export interface SessionRepository {
  /** The open session of a batch, or null when the batch has none. */
  findOpenByBatchId(batchId: string): Promise<WeighingSession | null>;
  /** The session with this id, or null when there is none. */
  findById(sessionId: string): Promise<WeighingSession | null>;
  /** Stores the session and its components. */
  save(session: WeighingSession): Promise<void>;
}
