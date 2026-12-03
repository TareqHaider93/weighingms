import type { AppPrismaClient } from "../persistence/prisma-client";
import type { Container } from "./container";
import type { ContainerRepository } from "./container-repository";

interface ContainerRow {
  id: string;
  type: Container["type"];
  tag: string;
  tareMg: number;
  isInService: boolean;
}

function toContainer(row: ContainerRow): Container {
  return {
    containerId: row.id,
    type: row.type,
    tag: row.tag,
    tareMg: row.tareMg,
    isInService: row.isInService,
  };
}

/** Stores containers in MongoDB through Prisma. Covered by the Docker-based tests. */
export class PrismaContainerRepository implements ContainerRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async findById(containerId: string): Promise<Container | null> {
    const row = await this.prisma.container.findUnique({
      where: { id: containerId },
    });
    return row ? toContainer(row) : null;
  }

  async findByTag(tag: string): Promise<Container | null> {
    const row = await this.prisma.container.findUnique({ where: { tag } });
    return row ? toContainer(row) : null;
  }

  async save(container: Container): Promise<void> {
    const data = {
      type: container.type,
      tag: container.tag,
      tareMg: container.tareMg,
      isInService: container.isInService,
    };
    await this.prisma.container.upsert({
      where: { id: container.containerId },
      create: { id: container.containerId, ...data },
      update: data,
    });
  }
}
