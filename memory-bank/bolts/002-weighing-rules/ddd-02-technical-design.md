---
unit: 001-weighing-rules
bolt: 002-weighing-rules
stage: design
status: pending-approval
updated: 2026-12-01T15:45:00Z
---

# Technical Design - weighing-rules (bolt 002: tolerance, classification, hints and surplus)

This design turns the approved model into modules. It stays at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Same functional core as bolt 001.** Pure functions and immutable plain values in `src/shared`, with no I/O, clock or state. The API and the web app import the very same rules, so the screen and the server can never disagree about UNDER, ACCEPTABLE or OVER. Only a domain layer exists.

## Module Layout

New files inside `src/shared/src/weighing-rules/`, each with a sibling test file, exported only through the package index:

- `basis-points`: the BasisPoints value and its factory
- `quantity-arithmetic`: add, subtract (floored at zero) and absolute difference on quantities
- `tolerance`: ToleranceRule, Tolerance, their factories and the ToleranceResolver
- `acceptable-range`: AcceptableRange and the RangeBuilder
- `weighing-target`: WeighingTarget, which ties a target, its tolerance, its range and its scale together
- `weight-evaluation`: WeightResult, WeightHints, Surplus, WeightEvaluation, and the classifier, hint, surplus and evaluator functions

`errors.ts` gains three error builders and `quantity.ts` is unchanged. Nothing in this bolt reads or writes anything outside memory.

## Public API (module contract)

| Name | Kind | Inputs | Output | Errors |
|------|------|--------|--------|--------|
| BasisPoints, basisPoints | type, function | a number | whole hundredths of a percent, 0 up | INVALID_PERCENTAGE |
| addQuantities, subtractQuantities, differenceBetween | functions | two Quantity values | Quantity (subtract floors at zero) | INVALID_QUANTITY on overflow |
| createToleranceRule | function | percentage (basis points), minimum (milligrams) | ToleranceRule | INVALID_TOLERANCE_RULE |
| toleranceFromQuantity | function | a Quantity | Tolerance | INVALID_TOLERANCE |
| resolveTolerance | function | target, scale profile, recipe tolerance (optional), ToleranceRule | Tolerance | INVALID_TOLERANCE |
| buildAcceptableRange | function | target, Tolerance | AcceptableRange | INVALID_TOLERANCE |
| createWeighingTarget | function | target, Tolerance, ScaleProfile | WeighingTarget | INVALID_TARGET |
| classifyWeight | function | reading, WeighingTarget | `UNDER`, `ACCEPTABLE` or `OVER` | none |
| evaluateWeight | function | reading, WeighingTarget, approaching percentage (basis points) | WeightEvaluation | none |

A WeightEvaluation holds: the result, `targetAchieved`, `approaching`, the surplus (amount and basis points, both zero unless OVER), and the remaining quantity (never negative). Every quantity is a Quantity in milligrams; every percentage is basis points. Display text such as "2.55%" is made by the screen, not by this unit.

## Key Design Decisions

1. **Percentages are whole basis points (ADR-2, proposed).** 0.5% is 50. The same number goes into MongoDB and into JSON, and no floating-point percentage is ever compared with a weight.
2. **Wide arithmetic uses BigInt, results are checked.** Products such as target times percentage can exceed the safe integer range in the middle of a calculation, so they are computed with BigInt and converted back only after a range check. The result is always a plain integer.
3. **Rounding is explicit and one-directional per rule.**
   - Default tolerance: the larger of (target times percentage) and the minimum, then rounded **up** to a whole resolution step of the scale.
   - Surplus percentage: rounded to the nearest basis point, halves up (94.0 g target, 96.4 g reading: 2.4 g over, 255 basis points, shown as 2.55%).
   - "Approaching": compared exactly with integer multiplication; no rounding at all.
4. **The range is derived, never stored on its own.** WeighingTarget builds it from target and tolerance, so a target and a range that disagree cannot be created. Target and range stay separate fields (PDF section 7).
5. **Boundaries are inclusive.** Reading equal to the minimum or the maximum is ACCEPTABLE.
6. **The minimum is clamped at zero; the maximum is range-checked.** A tolerance larger than the target gives a minimum of zero, and a maximum beyond the safe integer range is rejected.
7. **Hints are computed from the reading and never feed back into the result.** `targetAchieved` means the reading is within one resolution step of the target, either side. `approaching` means the result is UNDER and the reading times 10000 is at least the target times (10000 minus the percentage). With the default 10% a 94.0 g target is "approaching" from 84.6 g.
8. **Recipe tolerance is never altered.** Only a tolerance worked out from the default rule is rounded to the scale's step.
9. **The unit does not choose the scale.** The caller selects the profile with `selectScale` from bolt 001 and passes it in, so selection and tolerance stay separate concerns.

## Data Persistence

None. Unit 003 (bolt 005) stores the default tolerance rule per scale and the approaching percentage, in the same units used here, and passes them in through the factories above.

## Security Design

Not applicable: no network, user or secret. Every public function validates its inputs; error details carry only numbers and short codes.

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams, no floating point | Quantities and percentages are integers; intermediate products use BigInt; no division on floating-point numbers |
| NFR-04 Boundary correctness, 100% coverage | Table-driven tests on both sides of every boundary; the shared package keeps its 100% coverage rule |
| Performance | Constant-time work; fast enough to run on every scale reading (NFR-01) |
| Maintainability | One concern per file; a small public surface |

## Error Handling

All errors are the shared `AppError`, status 400.

| Error Type | Code | Response |
|------------|------|----------|
| Percentage that is not a whole number, negative or above range | INVALID_PERCENTAGE | 400; details: the value |
| Rule with a percentage of zero or above 100%, or a minimum of zero | INVALID_TOLERANCE_RULE | 400; details: field and reason |
| Tolerance of zero, or one that makes the range overflow | INVALID_TOLERANCE | 400; details: the value |
| Arithmetic leaving the safe integer range | INVALID_QUANTITY | 400; existing code |
| Zero target | INVALID_TARGET | 400; existing code |

## Test Design (drives Stage 4 and Stage 5)

Test-first, in these groups:

- **Basis points**: 0, 50 and 10000 accepted; negative, fractional, NaN and above the safe range rejected.
- **Arithmetic**: add and subtract on small values; subtract below zero gives zero; difference is symmetric; overflow rejected.
- **Tolerance resolution**:
  - A recipe tolerance is returned unchanged (500 mg for Yellow RGB).
  - The default for 94 g at 0.5% with a 100 mg step is 470 mg, rounded up to 500 mg.
  - The minimum floor wins for a tiny target.
  - An already exact value is not rounded further.
  - The 1 g step on the Heavy-Duty Scale rounds up to a whole gram.
- **Range**: 1.000 kg with 0.010 kg gives 0.990 to 1.010 kg; a tolerance larger than the target clamps the minimum to zero; a maximum beyond the safe range is rejected.
- **Classification**:
  - The workbook's five readings: 93.4 UNDER, 93.5 ACCEPTABLE, 94.0 ACCEPTABLE, 94.5 ACCEPTABLE, 94.6 OVER.
  - The PDF's five readings: 0.980 UNDER, 0.995 ACCEPTABLE, 1.000 ACCEPTABLE, 1.008 ACCEPTABLE, 1.020 OVER.
  - The same weight judged on two scale configurations.
- **Hints**: target achieved at the target and one step either side, not two steps away; approaching exactly at the percentage boundary and just below it; approaching never true when ACCEPTABLE or OVER; hints leave the result unchanged for every reading.
- **Surplus**: 96.4 g against 94.0 g gives 2400 mg and 255 basis points; exactly one step over; zero surplus for UNDER and ACCEPTABLE; remaining quantity is zero from the target upwards.
- **Evaluation**: one end-to-end evaluation per result state.
- **Immutability**: created values cannot be changed.

## External Dependencies

None. Only the shared kernel from bolt 001.

## Open Points for Your Review

1. **Surplus definition**: confirmed in Stage 1 as above the target (to be recorded).
2. **ADR-2** (basis points) is written in Stage 3 if you want it recorded as a decision; otherwise it stays as a design decision here.
