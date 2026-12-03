export { AppError, isAppError } from "./errors/app-error";
export type {
  AppErrorOptions,
  ErrorBody,
  ErrorResponse,
} from "./errors/app-error";

// Weighing rules (unit 001): quantities in milligrams, scale profiles, scale selection, kilogram text.
export { formatKilograms } from "./weighing-rules/kilogram-format";
export {
  quantityFromDecimal,
  quantityFromMilligrams,
} from "./weighing-rules/quantity";
export type { Quantity } from "./weighing-rules/quantity";
export type { DecimalUnit } from "./weighing-rules/decimal-input";
export { createScaleProfile } from "./weighing-rules/scale-profile";
export type {
  ScaleProfile,
  ScaleProfileInput,
} from "./weighing-rules/scale-profile";
export {
  createScaleSelectionRule,
  selectScale,
} from "./weighing-rules/scale-selection";
export type {
  ScaleSelectionRule,
  ScaleSelectionRuleInput,
} from "./weighing-rules/scale-selection";
export { createToleranceRule } from "./weighing-rules/tolerance-rule";
export type {
  ToleranceRule,
  ToleranceRuleInput,
} from "./weighing-rules/tolerance-rule";
export {
  acceptableRange,
  createWeighingTarget,
} from "./weighing-rules/weighing-target";
export type {
  WeighingTarget,
  WeighingTargetInput,
} from "./weighing-rules/weighing-target";
export { WeightClassification } from "./weighing-rules/weight-classification";
export type { WeightHints } from "./weighing-rules/weight-hints";
export type { Surplus } from "./weighing-rules/surplus";
export {
  approachingThreshold,
  classify,
  computeSurplus,
  resolveTolerance,
} from "./weighing-rules/weight-classifier";
export type { WeightResult } from "./weighing-rules/weight-classifier";
