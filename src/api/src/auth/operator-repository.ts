import type { Operator } from "./operator";

/** The persistence boundary for operators. The auth logic depends on this, never on Prisma. */
export interface OperatorRepository {
  findByBadgeId(badgeId: string): Promise<Operator | null>;
  findById(operatorId: string): Promise<Operator | null>;
  save(operator: Operator): Promise<void>;
}
