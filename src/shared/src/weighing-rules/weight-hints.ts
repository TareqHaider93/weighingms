/**
 * Advisory flags that never influence the classification.
 *
 * "Target achieved" means the reading is within one scale resolution step of the target.
 * "Approaching" means the reading is still UNDER and is at or above
 * `target * (1 - approachingPercent / 100)` — the configured gap below the target that still counts
 * as approaching (FR-21; default 10%, i.e. approaching once the reading reaches 90% of the target).
 *
 * Both flags can be true at once.
 */
export interface WeightHints {
  readonly isTargetAchieved: boolean;
  readonly isApproaching: boolean;
}
