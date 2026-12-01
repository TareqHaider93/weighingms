import type { AppPrismaClient } from "../persistence/prisma-client";
import type { Operator } from "./operator";
import type { OperatorRepository } from "./operator-repository";

interface OperatorRow {
  id: string;
  name: string;
  badgeId: string;
  role: Operator["role"];
  pinHash: string;
  active: boolean;
}

function toOperator(row: OperatorRow): Operator {
  return {
    operatorId: row.id,
    name: row.name,
    badgeId: row.badgeId,
    role: row.role,
    pinHash: row.pinHash,
    active: row.active,
  };
}

/** Stores operators in MongoDB through Prisma. Covered by the Docker-based tests. */
export class PrismaOperatorRepository implements OperatorRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async findByBadgeId(badgeId: string): Promise<Operator | null> {
    const row = await this.prisma.operator.findUnique({ where: { badgeId } });
    return row ? toOperator(row) : null;
  }

  async findById(operatorId: string): Promise<Operator | null> {
    const row = await this.prisma.operator.findUnique({
      where: { id: operatorId },
    });
    return row ? toOperator(row) : null;
  }

  async save(operator: Operator): Promise<void> {
    const data = {
      name: operator.name,
      badgeId: operator.badgeId,
      role: operator.role,
      pinHash: operator.pinHash,
      active: operator.active,
    };
    await this.prisma.operator.upsert({
      where: { id: operator.operatorId },
      create: { id: operator.operatorId, ...data },
      update: data,
    });
  }
}
