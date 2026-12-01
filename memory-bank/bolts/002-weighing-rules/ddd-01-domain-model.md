---
stage: model
bolt: 002-weighing-rules
created: 2026-12-01T15:25:00Z
---

## Static Model: weighing-rules (bolt 002: tolerance, classification, hints and surplus)

Stories covered: **003-tolerance-and-acceptable-range**, **004-classify-weight** and **005-hints-and-surplus**. This bolt extends the shared kernel from bolt 001 (quantities, scale profiles, scale selection). It is still pure logic: no I/O, no clock, no persistence. As before the model has value objects and domain services only.

### Entities

- **None.** Nothing here has an identity or lifecycle. A reading is judged, not tracked.

### Value Objects

- **BasisPoints**: *Properties*: a whole number of hundredths of a percent (50 means 0.5%, 10000 means 100%). *Constraints*: a safe integer from 0 up; creating one outside that is rejected. All percentages in the rules are stored this way so no floating-point percentage ever enters a weighing decision. (Proposed as ADR-2, see the review points.)
- **ToleranceRule**: *Properties*: a percentage of the target (BasisPoints) and an absolute minimum (a Quantity). *Constraints*: the percentage is above zero and at most 100%; the minimum is above zero. It describes the default tolerance for one scale when the recipe gives none.
- **Tolerance**: *Properties*: a Quantity, the allowed distance below and above the target. *Constraints*: above zero. It is either taken from the recipe or worked out from a ToleranceRule.
- **AcceptableRange**: *Properties*: a minimum and a maximum Quantity. *Constraints*: minimum is at most the target and maximum is at least the target; both ends are **inclusive**; the minimum never goes below zero (a tolerance larger than the target clamps it to zero); the maximum must stay within the safe integer range. The target and the range are always kept as separate values (PDF section 7).
- **WeighingTarget**: *Properties*: the target, its Tolerance, the resulting AcceptableRange and the ScaleProfile the weighing happens on. *Constraints*: the target is above zero; the range follows from target and tolerance and cannot be set separately.
- **WeightResult**: *Properties*: one of UNDER, ACCEPTABLE, OVER. *Constraints*: exactly one per reading; it is the only thing that gates confirmation.
- **WeightHints**: *Properties*: two true-or-false flags, *target achieved* and *approaching*. *Constraints*: they never change the WeightResult. *Approaching* can only be true while the result is UNDER.
- **Surplus**: *Properties*: the amount above the target (a Quantity) and that amount as a percentage of the target (BasisPoints). *Constraints*: zero unless the result is OVER.
- **WeightEvaluation**: *Properties*: the WeightResult, the WeightHints, the Surplus and the quantity still to weigh (never negative). It is the single answer the API and the UI use for a reading.

### Aggregates

- **None.** Each value validates itself on creation; there is no object whose consistency spans several changes.

### Domain Events

- **None.** Evaluation is a pure calculation. Events such as "weight confirmed" belong to the weighing session (unit 009).

### Domain Services

- **ToleranceResolver**: *Operations*: give the tolerance for a target. *Rules*:
  - A tolerance supplied by the recipe is used as given.
  - Otherwise the tolerance is the target times the rule's percentage, but never below the rule's minimum.
  - The percentage part is rounded **up** to a whole multiple of the scale's resolution, so the band edges are values the scale can really show (proposed, see the review points).
  - *Dependencies*: ToleranceRule, ScaleProfile.
- **RangeBuilder**: *Operations*: turn a target and a tolerance into an AcceptableRange (minimum clamped at zero). Example from the stories: 1.000 kg with 0.010 kg gives 0.990 to 1.010 kg.
- **WeightClassifier**: *Operations*: classify a reading against a WeighingTarget. Below the minimum is UNDER; above the maximum is OVER; the minimum, the maximum and everything between are ACCEPTABLE. Examples: Yellow RGB 94.0 g with 0.5 g gives 93.4 UNDER, 93.5, 94.0 and 94.5 ACCEPTABLE, 94.6 OVER. The PDF example 1.000 kg with 0.010 kg gives 0.980 UNDER, 0.995, 1.000 and 1.008 ACCEPTABLE, 1.020 OVER.
- **HintCalculator**: *Operations*: work out the two hints. *Target achieved* is true when the reading is within one resolution step of the target. *Approaching* is true when the result is UNDER and the reading is at least the target reduced by the configured percentage (default 10%, from the mockup's 90%).
- **SurplusCalculator**: *Operations*: for an OVER reading, the amount above the target and its percentage of the target (rounded half-up in basis points). Example from the stories: target 94.0 g and reading 96.4 g gives +2.4 g, which is 2.55%.
- **WeightEvaluator**: *Operations*: combine the services above into one WeightEvaluation for a reading. The "still to weigh" amount is the target minus the reading, never below zero.
- **QuantityArithmetic**: *Operations*: add two quantities; subtract with the result floored at zero; absolute difference. All checked for the safe integer range.

### Repository Interfaces

- **None.** The configuration these rules need (default tolerance per scale and the approaching percentage) is supplied by unit 003 through the factories; this unit never reads or stores anything.

### Domain Errors

All through the shared `AppError`, status 400:

- **INVALID_PERCENTAGE**: a percentage that is not a whole number of basis points in range
- **INVALID_TOLERANCE_RULE**: a rule that breaks its constraints
- **INVALID_TOLERANCE**: a tolerance of zero or one that overflows the range
- **INVALID_QUANTITY**: arithmetic that would leave the safe integer range (existing code)

### Ubiquitous Language

- **Tolerance**: the allowed distance from the target, below and above
- **Acceptable range**: the target minus and plus the tolerance, ends included
- **Target**: what the recipe asks for. It is not the range; both are always shown separately.
- **Basis point**: one hundredth of a percent
- **Result**: UNDER, ACCEPTABLE or OVER; the only thing that allows or blocks confirmation
- **Hint**: an advisory flag ("target achieved", "approaching"); never changes the result
- **Surplus**: how far a reading is above the target
- **Resolution step**: the smallest step of the scale in use

### Coverage of the Stories

- **003-tolerance-and-acceptable-range**: RangeBuilder and ToleranceResolver (recipe tolerance, default fallback, the minimum floor, the zero clamp)
- **004-classify-weight**: WeightClassifier, with the workbook's five readings and the PDF's five readings, plus the same weight judged on two different scale configurations
- **005-hints-and-surplus**: HintCalculator and SurplusCalculator, including the unchanged three-state result

### Points for Your Review

1. **Surplus definition.** The BRD glossary defines surplus as the quantity above the tolerance **maximum** (96.4 g against 94.5 g gives 1.9 g). The story, the mockup's panel and requirement FR-28 all measure it above the **target** (2.4 g, 2.55%). I follow the story and the mockup, and the model can also expose the amount above the maximum if you want both.
2. **Rounding the default tolerance up to the scale's resolution.** A 0.5% tolerance of 94 g is 470 mg, which a 100 mg scale cannot show as a band edge. I round such a computed tolerance **up to a whole resolution step** (500 mg). Recipe-supplied tolerances are never changed.
3. **Percentages as basis points.** I recommend recording this in Stage 3 as **ADR-2**, because bolts 005 (configuration) and the database use the same representation.
4. **No tolerance above the target.** A tolerance larger than the target is allowed but clamps the minimum at zero.
