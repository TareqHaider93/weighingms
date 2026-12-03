import { AppError, quantityFromMilligrams } from "@weighingms/shared";
import type { Quantity } from "@weighingms/shared";

import type { ContainerType } from "./container";
import type { ContainerRepository } from "./container-repository";

/** A container found for the operator, with its tare as a validated quantity. */
export interface ContainerLookup {
  containerId: string;
  type: ContainerType;
  tag: string;
  tareMg: Quantity;
}

export interface ContainerService {
  /** Finds an in-service container by id, then by tag. Throws a typed error when it cannot be used. */
  lookup(idOrTag: string): Promise<ContainerLookup>;
}

export interface ContainerServiceDependencies {
  containers: ContainerRepository;
}

function notFound(idOrTag: string): AppError {
  return new AppError(
    "CONTAINER_NOT_FOUND",
    "No container has this id or tag",
    { status: 404, details: { idOrTag } },
  );
}

function outOfService(containerId: string): AppError {
  return new AppError(
    "CONTAINER_OUT_OF_SERVICE",
    "This container is out of service",
    { status: 409, details: { containerId } },
  );
}

function ambiguous(idOrTag: string): AppError {
  return new AppError(
    "CONTAINER_AMBIGUOUS",
    "This id or tag matches more than one container",
    { status: 500, details: { idOrTag } },
  );
}

function invalidTare(containerId: string, cause: unknown): AppError {
  return new AppError(
    "CONTAINER_TARE_INVALID",
    "The stored tare of this container is not valid",
    { status: 500, details: { containerId }, cause },
  );
}

export function createContainerService({
  containers,
}: ContainerServiceDependencies): ContainerService {
  return {
    async lookup(idOrTag) {
      const [byId, byTag] = await Promise.all([
        containers.findById(idOrTag),
        containers.findByTag(idOrTag),
      ]);
      if (byId && byTag && byId.containerId !== byTag.containerId) {
        throw ambiguous(idOrTag);
      }

      const container = byId ?? byTag;
      if (!container) {
        throw notFound(idOrTag);
      }
      if (!container.isInService) {
        throw outOfService(container.containerId);
      }

      let tareMg: Quantity;
      try {
        tareMg = quantityFromMilligrams(container.tareMg);
      } catch (error) {
        throw invalidTare(container.containerId, error);
      }
      return {
        containerId: container.containerId,
        type: container.type,
        tag: container.tag,
        tareMg,
      };
    },
  };
}
