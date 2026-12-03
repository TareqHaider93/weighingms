import { describe, expect, it } from "vitest";

import { createContainerService } from "./container-service";
import { seedContainers, TRAINING_CONTAINERS } from "./seed-containers";
import { InMemoryContainerRepository } from "./testing/in-memory-container-repository";

describe("seedContainers", () => {
  it("creates the six training containers", async () => {
    const containers = new InMemoryContainerRepository();

    const result = await seedContainers({ containers });

    expect(result).toEqual({ created: 6, skipped: 0 });
    expect(containers.all()).toHaveLength(6);
  });

  it("gives the buckets 214 g and the drums 1.850 kg of tare, in milligrams", async () => {
    const containers = new InMemoryContainerRepository();
    await seedContainers({ containers });

    for (const bucketId of ["C-09", "C-11", "C-12"]) {
      expect(await containers.findById(bucketId)).toMatchObject({
        type: "BUCKET",
        tareMg: 214_000,
        isInService: true,
      });
    }
    for (const drumId of ["D-03", "D-05"]) {
      expect(await containers.findById(drumId)).toMatchObject({
        type: "DRUM",
        tareMg: 1_850_000,
        isInService: true,
      });
    }
  });

  it("tags every container with CT- plus its id", async () => {
    const containers = new InMemoryContainerRepository();
    await seedContainers({ containers });

    for (const stored of containers.all()) {
      expect(stored.tag).toBe(`CT-${stored.containerId}`);
    }
  });

  it("includes exactly one container that is out of service, C-13", () => {
    const outOfService = TRAINING_CONTAINERS.filter(
      (training) => !training.isInService,
    );

    expect(outOfService.map((training) => training.containerId)).toEqual([
      "C-13",
    ]);
  });

  it("can be looked up afterwards, and refuses C-13", async () => {
    const containers = new InMemoryContainerRepository();
    await seedContainers({ containers });
    const service = createContainerService({ containers });

    await expect(service.lookup("C-12")).resolves.toMatchObject({
      tareMg: 214_000,
    });
    await expect(service.lookup("CT-D-03")).resolves.toMatchObject({
      containerId: "D-03",
      tareMg: 1_850_000,
    });
    await expect(service.lookup("C-13")).rejects.toMatchObject({
      code: "CONTAINER_OUT_OF_SERVICE",
    });
  });

  it("can be run twice without creating duplicates or changing stored data", async () => {
    const containers = new InMemoryContainerRepository();
    await seedContainers({ containers });
    const changed = {
      containerId: "C-12",
      type: "BUCKET" as const,
      tag: "CT-C-12",
      tareMg: 230_000,
      isInService: false,
    };
    await containers.save(changed);

    const second = await seedContainers({ containers });

    expect(second).toEqual({ created: 0, skipped: 6 });
    expect(containers.all()).toHaveLength(6);
    expect(await containers.findById("C-12")).toEqual(changed);
  });
});
