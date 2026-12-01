import type { Container } from "../container";
import type { ContainerRepository } from "../container-repository";

/** Test support: an in-memory stand-in for the Prisma container repository. */
export class InMemoryContainerRepository implements ContainerRepository {
  private readonly containers = new Map<string, Container>();

  findById(containerId: string): Promise<Container | null> {
    const found = this.containers.get(containerId);
    return Promise.resolve(found ? { ...found } : null);
  }

  findByTag(tag: string): Promise<Container | null> {
    const found = [...this.containers.values()].find(
      (container) => container.tag === tag,
    );
    return Promise.resolve(found ? { ...found } : null);
  }

  save(container: Container): Promise<void> {
    this.containers.set(container.containerId, { ...container });
    return Promise.resolve();
  }

  all(): Container[] {
    return [...this.containers.values()];
  }
}
