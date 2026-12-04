import { AppError } from "@weighingms/shared";

import type { OrgatexRecipe } from "../orgatex/orgatex-types";

/**
 * The recipe as the station shows it.
 *
 * The adapter already speaks in whole milligrams (ADR-1), so nothing is converted here. The component states the
 * station's own unit, which is the milligram: the outside system's grams and kilograms stopped at the adapter,
 * and the screen unit is applied at the edge (D-1).
 */

/** One component of the recipe, in the station's terms. */
export interface RecipeComponentView {
  /** The chemical's own id, as the outside system names it. */
  readonly chemicalId: string;
  /** The chemical's name. */
  readonly name: string;
  /** Whether the chemical is a dye or an auxiliary. */
  readonly kind: string;
  /** The quantity to weigh, in whole milligrams. */
  readonly targetMg: number;
  /** The permitted deviation, in whole milligrams. */
  readonly toleranceMg: number;
  /** The unit of `targetMg` and `toleranceMg`. The station has exactly one. */
  readonly unit: string;
  /** Where the component sits in the recipe. */
  readonly sequence: number;
  /** The lot the recipe proposes for this chemical. */
  readonly proposedLot: string;
}

/** The whole recipe of one batch. */
export interface RecipeView {
  /** The batch the recipe belongs to. */
  readonly batchId: string;
  /** The shade the recipe is for. */
  readonly shade: string;
  /** The components, in the order they are to be weighed. */
  readonly components: readonly RecipeComponentView[];
}

/** The unit every quantity in the station carries. */
export const STATION_QUANTITY_UNIT = "mg";

/**
 * A recipe with no components is not an empty recipe: it is a broken answer.
 *
 * There is nothing to weigh, so the station would show an empty rail and let the operator believe there was no
 * work left. The recipe is refused instead, and the refusal leaves the selection unmade.
 */
export function recipeInvalid(batchId: string): AppError {
  return new AppError("RECIPE_INVALID", "The recipe is not valid", {
    status: 502,
    details: { batchId, reason: "the recipe has no components" },
  });
}

/**
 * The recipe the station shows.
 *
 * The components keep the order the outside system gave them, because that order is the order they are weighed
 * in. Nothing is sorted, renamed or dropped.
 */
export function recipeView(recipe: OrgatexRecipe): RecipeView {
  if (recipe.components.length === 0) {
    throw recipeInvalid(recipe.batchId);
  }
  return {
    batchId: recipe.batchId,
    shade: recipe.shade,
    components: recipe.components.map((component) => ({
      chemicalId: component.code,
      name: component.name,
      kind: component.kind,
      targetMg: component.target,
      toleranceMg: component.tolerance,
      unit: STATION_QUANTITY_UNIT,
      sequence: component.position,
      proposedLot: component.lotNumber,
    })),
  };
}
