import { describe, expect, it } from "vitest";

import { createSeedBatches } from "./seed-data";

const PLAIN_DECIMAL = /^\d+(\.\d+)?$/;

describe("createSeedBatches", () => {
  it("returns the four training batches in queue order", () => {
    const ids = createSeedBatches().map((batch) => batch.batchId);

    expect(ids).toEqual(["B-24187", "B-24188", "B-24190", "B-24191"]);
  });

  it("gives each batch its order, machine, fabric, shade and status", () => {
    const [b24187, b24188, b24190, b24191] = createSeedBatches();

    expect(b24187).toMatchObject({
      orderNumber: "SO-9931",
      machine: "JET-04",
      fabric: {
        description: "100% CTN knit",
        weight: { value: "480", unit: "kg" },
      },
      shade: "Teal 4C",
      status: "RELEASED",
    });
    expect(b24188).toMatchObject({
      orderNumber: "SO-9931",
      machine: "JET-07",
      shade: "Teal 4C",
      status: "QUEUED",
    });
    expect(b24190).toMatchObject({
      orderNumber: "SO-9944",
      machine: "JET-02",
      shade: "Navy 12",
      status: "RELEASED",
    });
    expect(b24191).toMatchObject({
      orderNumber: "SO-9947",
      machine: "WINCH-01",
      shade: "Rose 08",
      status: "QUEUED",
    });
  });

  it("has two RELEASED batches and two QUEUED batches", () => {
    const statuses = createSeedBatches().map((batch) => batch.status);

    expect(statuses.filter((status) => status === "RELEASED")).toHaveLength(2);
    expect(statuses.filter((status) => status === "QUEUED")).toHaveLength(2);
  });

  it("gives the recipes 5, 5, 7 and 4 components", () => {
    const counts = createSeedBatches().map((batch) => batch.components.length);

    expect(counts).toEqual([5, 5, 7, 4]);
  });

  it("gives B-24187 the five components of the mockup", () => {
    const [b24187] = createSeedBatches();

    expect(b24187?.components).toEqual([
      {
        position: 1,
        code: "DYE-1180",
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        target: { value: "1240.0", unit: "g" },
        tolerance: { value: "6.0", unit: "g" },
        lotNumber: "2026-0341",
      },
      {
        position: 2,
        code: "DYE-2204",
        name: "Remazol Red RB",
        kind: "DYE",
        target: { value: "386.0", unit: "g" },
        tolerance: { value: "2.0", unit: "g" },
        lotNumber: "2026-0298",
      },
      {
        position: 3,
        code: "DYE-4471",
        name: "Remazol Yellow RGB",
        kind: "DYE",
        target: { value: "94.0", unit: "g" },
        tolerance: { value: "0.5", unit: "g" },
        lotNumber: "2026-0387",
      },
      {
        position: 4,
        code: "AUX-0101",
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        target: { value: "24.000", unit: "kg" },
        tolerance: { value: "0.120", unit: "kg" },
        lotNumber: "2026-0112",
      },
      {
        position: 5,
        code: "AUX-0107",
        name: "Soda Ash",
        kind: "AUXILIARY",
        target: { value: "9.600", unit: "kg" },
        tolerance: { value: "0.048", unit: "kg" },
        lotNumber: "2026-0155",
      },
    ]);
  });

  it("serves dyes in grams and auxiliaries in kilograms as exact decimal text", () => {
    for (const batch of createSeedBatches()) {
      batch.components.forEach((component, index) => {
        const unit = component.kind === "DYE" ? "g" : "kg";
        expect(component.position).toBe(index + 1);
        expect(component.target.unit).toBe(unit);
        expect(component.tolerance.unit).toBe(unit);
        expect(component.target.value).toMatch(PLAIN_DECIMAL);
        expect(component.tolerance.value).toMatch(PLAIN_DECIMAL);
        expect(component.lotNumber).not.toBe("");
      });
    }
  });

  it("uses each component code once per recipe", () => {
    for (const batch of createSeedBatches()) {
      const codes = batch.components.map((component) => component.code);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });

  it("returns fresh data on every call so a change does not leak", () => {
    const [batch] = createSeedBatches();
    if (batch === undefined) {
      throw new Error("expected a seed batch");
    }
    batch.status = "WEIGHED";

    expect(createSeedBatches()[0]?.status).toBe("RELEASED");
  });
});
