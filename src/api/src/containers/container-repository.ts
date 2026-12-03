import type { Container } from "./container";

/** The persistence boundary for containers. The lookup logic depends on this, never on Prisma. */
export interface ContainerRepository {
  findById(containerId: string): Promise<Container | null>;
  findByTag(tag: string): Promise<Container | null>;
  save(container: Container): Promise<void>;
}
