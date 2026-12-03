import { describe, expect, it } from "vitest";

import * as shared from "./index";

describe("the package's public entry point", () => {
  it("exports the error type and the weighing rules, and nothing unexpected", () => {
    expect(Object.keys(shared).sort()).toEqual([
      "AppError",
      "WeightClassification",
      "acceptableRange",
      "approachingThreshold",
      "classify",
      "computeSurplus",
      "createScaleProfile",
      "createScaleSelectionRule",
      "createToleranceRule",
      "createWeighingTarget",
      "formatKilograms",
      "isAppError",
      "quantityFromDecimal",
      "quantityFromMilligrams",
      "resolveTolerance",
      "selectScale",
    ]);
  });
});
