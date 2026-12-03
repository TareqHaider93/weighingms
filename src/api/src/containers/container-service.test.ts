import { describe, expect, it } from "vitest";

import type { Container } from "./container";
import { createContainerService } from "./container-service";
import { InMemoryContainerRepository } from "./testing/in-memory-container-repository";

function container(overrides: Partial<Container> = {}): Container {
  return {
    containerId: "C-12",
    type: "BUCKET",
    tag: "CT-C-12",
    tareMg: 214_000,
    isInService: true,
    ...overrides,
  };
}

async function build(...containers: Container[]) {
  const repository = new InMemoryContainerRepository();
  for (const stored of containers) {
    await repository.save(stored);
  }
  return createContainerService({ containers: repository });
}

describe("lookup", () => {
  it("finds a container by its id and returns the tare in milligrams", async () => {
    const service = await build(container());

    const found = await service.lookup("C-12");

    expect(found).toEqual({
      containerId: "C-12",
      type: "BUCKET",
      tag: "CT-C-12",
      tareMg: 214_000,
    });
  });

  it("finds a container by the tag a scanner delivers", async () => {
    const service = await build(
      container(),
      container({
        containerId: "D-03",
        type: "DRUM",
        tag: "CT-D-03",
        tareMg: 1_850_000,
      }),
    );

    const found = await service.lookup("CT-D-03");

    expect(found.containerId).toBe("D-03");
    expect(found.type).toBe("DRUM");
    expect(found.tareMg).toBe(1_850_000);
  });

  it("returns only the id, type, tag and tare", async () => {
    const service = await build(container());

    const found = await service.lookup("C-12");

    expect(Object.keys(found).sort()).toEqual([
      "containerId",
      "tag",
      "tareMg",
      "type",
    ]);
  });

  it("accepts a container whose id and tag are the same text", async () => {
    const service = await build(
      container({ containerId: "X-1", tag: "X-1", tareMg: 5_000 }),
    );

    const found = await service.lookup("X-1");

    expect(found.containerId).toBe("X-1");
  });

  it("accepts a tare of zero", async () => {
    const service = await build(container({ tareMg: 0 }));

    const found = await service.lookup("C-12");

    expect(found.tareMg).toBe(0);
  });

  it("refuses an unknown id or tag with CONTAINER_NOT_FOUND", async () => {
    const service = await build(container());

    await expect(service.lookup("C-99")).rejects.toMatchObject({
      code: "CONTAINER_NOT_FOUND",
      status: 404,
      details: { idOrTag: "C-99" },
    });
  });

  it("refuses a container that is out of service with CONTAINER_OUT_OF_SERVICE", async () => {
    const service = await build(
      container({
        containerId: "C-13",
        tag: "CT-C-13",
        isInService: false,
      }),
    );

    await expect(service.lookup("C-13")).rejects.toMatchObject({
      code: "CONTAINER_OUT_OF_SERVICE",
      status: 409,
      details: { containerId: "C-13" },
    });
    await expect(service.lookup("CT-C-13")).rejects.toMatchObject({
      code: "CONTAINER_OUT_OF_SERVICE",
    });
  });

  it.each([
    ["a fraction of a milligram", 214_000.5],
    ["a negative number", -1],
    ["not a number", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
    ["beyond the safe integer range", Number.MAX_SAFE_INTEGER + 1],
  ])("refuses a stored tare that is %s", async (_name, tareMg) => {
    const service = await build(container({ tareMg }));

    await expect(service.lookup("C-12")).rejects.toMatchObject({
      code: "CONTAINER_TARE_INVALID",
      status: 500,
      details: { containerId: "C-12" },
    });
  });

  it("refuses ambiguous data where one id is another container's tag", async () => {
    const service = await build(
      container({ containerId: "C-12", tag: "CT-C-12" }),
      container({ containerId: "C-77", tag: "C-12" }),
    );

    await expect(service.lookup("C-12")).rejects.toMatchObject({
      code: "CONTAINER_AMBIGUOUS",
      status: 500,
    });
  });
});
