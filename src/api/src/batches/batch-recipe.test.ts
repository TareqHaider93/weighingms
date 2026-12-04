import { describe, expect, it } from "vitest";

import type { OrgatexRecipe } from "../orgatex/orgatex-types";
import { recipeView, recipeInvalid } from "./batch-recipe";

function component(
  overrides: Partial<OrgatexRecipe["components"][number]> = {},
) {
  return {
    position: 1,
    code: "DYE-1180",
    name: "Remazol Brill. Blue RSPL",
    kind: "DYE" as const,
    target: 1_240_000 as OrgatexRecipe["components"][number]["target"],
    tolerance: 6_000 as OrgatexRecipe["components"][number]["tolerance"],
    lotNumber: "2026-0341",
    ...overrides,
  };
}

function recipe(overrides: Partial<OrgatexRecipe> = {}): OrgatexRecipe {
  return {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [component()],
    ...overrides,
  };
}

describe("the recipe the station shows", () => {
  it("gives every component its chemical id, name, target, unit and tolerance", () => {
    const view = recipeView(recipe());

    expect(view.components[0]).toEqual({
      chemicalId: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      targetMg: 1_240_000,
      toleranceMg: 6_000,
      unit: "mg",
      sequence: 1,
      proposedLot: "2026-0341",
    });
  });

  it("keeps the quantities in whole milligrams", () => {
    const view = recipeView(
      recipe({
        components: [
          component({
            target: 24_000_000 as OrgatexRecipe["components"][number]["target"],
            tolerance:
              120_000 as OrgatexRecipe["components"][number]["tolerance"],
          }),
        ],
      }),
    );

    expect(Number.isInteger(view.components[0]?.targetMg)).toBe(true);
    expect(Number.isInteger(view.components[0]?.toleranceMg)).toBe(true);
    expect(view.components[0]?.targetMg).toBe(24_000_000);
    expect(view.components[0]?.toleranceMg).toBe(120_000);
  });

  it("keeps the components in the order the outside system gave them", () => {
    const view = recipeView(
      recipe({
        components: [
          component({ position: 1, code: "DYE-1180" }),
          component({ position: 2, code: "DYE-2204" }),
        ],
      }),
    );

    expect(view.components.map((entry) => entry.chemicalId)).toEqual([
      "DYE-1180",
      "DYE-2204",
    ]);
    expect(view.components.map((entry) => entry.sequence)).toEqual([1, 2]);
  });

  it("carries the batch and the shade the recipe belongs to", () => {
    const view = recipeView(recipe());

    expect(view.batchId).toBe("B-24187");
    expect(view.shade).toBe("Teal 4C");
  });

  it("refuses a recipe with no components, because there is nothing to weigh", () => {
    const error = recipeInvalid("B-24187");

    expect(error.code).toBe("RECIPE_INVALID");
    expect(error.status).toBe(502);
    expect(error.details["batchId"]).toBe("B-24187");
  });
});
