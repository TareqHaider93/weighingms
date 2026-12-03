/**
 * The three-state outcome of comparing a reading against a target. There is no fourth state and no
 * "unknown": a reading is always exactly one of the three.
 */
export enum WeightClassification {
  /** Below the acceptable range: more material is needed. */
  UNDER = "UNDER",
  /** Within the acceptable range, inclusive of both edges: the weight may be confirmed. */
  ACCEPTABLE = "ACCEPTABLE",
  /** Above the acceptable range: the material was poured past the target. */
  OVER = "OVER",
}
