---
unit: 001-weighing-rules
bolt: 002-weighing-rules
stage: model
status: complete
updated: 2026-12-03T15:56:00Z
---

# Static Model - Weighing Rules (tolerance, classification, hints, surplus)

## Bounded Context

**Weighing Rules** is a shared kernel: a pure, stateless bounded context that turns a weight reading and a
target into a decision. It owns the vocabulary of "acceptable", "over", "approaching" and "surplus", and
nothing else. It has no storage, no clock, no randomness and no I/O of any kind; every input arrives as an
argument and every output is a frozen value object.

The context is deliberately **not** the weighing session (unit 009). The session owns when a reading is
taken, who took it and whether a confirmed weight may be written. This context only answers the question
"given this reading and this target, what does the reading mean?" — which is why the same code serves the
API (server-side confirmation gate, FR-20) and the UI (colour of the readout, FR-21) and guarantees they
can never disagree.

Three decisions shape the model:

1. **All arithmetic is integer milligrams.** No floating point anywhere in the decision path (NFR-03). A
   tolerance of ±0.5 g is 500 mg, never 0.5. The representation itself is fixed by ADR-1 (branded
   integer milligrams); the rounding rules for the values *derived* in this context are recorded in
   ADR-2.
2. **Expected outcomes are values, not exceptions.** Underweight and overweight are normal results of
   weighing, so `classify` returns them rather than throwing. Only genuinely invalid *input* (a negative
   tolerance, a malformed rule) is an error, and those are `AppError` with HTTP 400.
3. **The configuration is an input, never a constant.** The threshold, the default tolerance percentage and
   the minimum tolerance, and the approaching percentage are all parameters. The shared kernel must not know
   that this factory's default tolerance is 10% — that belongs to unit 003 (station configuration), which
   holds it as data and passes it in.

### Story coverage

| Story | Covered by |
|---|---|
| 003-tolerance-and-acceptable-range | `ToleranceRule`, `WeighingTarget`, `resolveTolerance`, `acceptableRange` |
| 004-classify-weight | `WeightClassification`, `WeighingTarget`, `classify` |
| 005-hints-and-surplus | `WeightHints`, `Surplus`, `computeHints`, `computeSurplus` |

## Domain Entities

| Entity | Properties | Business Rules |
|--------|------------|----------------|
| (none) | - | This context defines no entity with identity. Every concept below is a value object: a weighing decision is fully described by its numbers and has no life span of its own. The session that owns a weighing is modelled in unit 009. |

## Value Objects

| Value Object | Properties | Constraints |
|--------------|------------|-------------|
| `ToleranceRule` | `percentage` (whole number, 0 or more), `minimumMg` (whole number of milligrams, 0 or more) | A default tolerance rule is a percentage of the target with an absolute floor. Both members are whole numbers; the percentage is expressed in whole percent (e.g. `2` means 2%), never a fraction. Creating one validates both members once and returns it frozen. The rule carries no tolerance of its own — it is a *recipe* for deriving one. |
| `WeighingTarget` | `targetMg`, `toleranceMg`, `minMg`, `maxMg` (all `Quantity`, integer milligrams) | The immutable statement of what must be weighed and what counts as acceptable. Invariant: `minMg <= targetMg <= maxMg`, and the band is symmetric about the target (`targetMg - minMg === maxMg - targetMg`). `targetMg` is above zero. The range is **inclusive at both ends** (D-3). The lower bound is clamped at zero: a tolerance wider than the target cannot produce a negative minimum, because a negative minimum of material is meaningless. |
| `WeightClassification` | `result`: `UNDER` \| `ACCEPTABLE` \| `OVER` | The three-state outcome of comparing a reading against a target. `UNDER` means below `minMg`; `ACCEPTABLE` means within `[minMg, maxMg]` inclusive; `OVER` means above `maxMg`. There is no fourth state and no "unknown": a reading is always exactly one of the three. |
| `WeightHints` | `isTargetAchieved` (boolean), `isApproaching` (boolean) | Advisory flags that never influence the classification. "Target achieved" means the reading is within one scale resolution step of the target. "Approaching" means the reading is still `UNDER` **and** is at or above `target * (1 - approachingPercent / 100)` — the configured gap below the target that still counts as approaching (FR-21; default 10%, i.e. approaching once the reading reaches 90% of the target). A reading that is `ACCEPTABLE` or `OVER` is never "approaching". Both flags can be true at once. |
| `Surplus` | `amountMg` (whole milligrams, 0 or more), `percentOfTarget` (number, 0 or more) | How much material was poured past the target. Only meaningful when the reading is `OVER`; for any other classification the surplus is absent rather than zero. `percentOfTarget` is a percentage (e.g. `2.55` means 2.55%), derived from `amountMg` against `targetMg`. |

## Aggregates

| Aggregate Root | Members | Invariants |
|----------------|---------|------------|
| `WeighingTarget` | `targetMg`, `toleranceMg`, `minMg`, `maxMg` | The only aggregate in this context. It guarantees that the band it exposes is internally consistent: `minMg = max(0, targetMg - toleranceMg)`, `maxMg = targetMg + toleranceMg`, and the band is symmetric about the target whenever the target exceeds the tolerance. Because it is the root, a caller cannot construct a target whose range contradicts its tolerance: `createWeighingTarget` derives the bounds itself rather than accepting them. |
| (none) | - | `ToleranceRule`, `WeightClassification`, `WeightHints` and `Surplus` are not aggregate roots. They are immutable values that either travel with a `WeighingTarget` or are produced by a pure function. |

## Domain Events

| Event | Trigger | Payload |
|-------|---------|---------|
| (none) | - | This context emits no events. It is a pure function of its inputs: the same reading and target always produce the same decision, and nothing that happens inside it changes the state of the world. Events that matter to the session — a reading confirmed, a batch completed — are raised by unit 009, which owns the weighing lifecycle. |

## Domain Services

| Service | Operations | Dependencies |
|---------|------------|--------------|
| `ToleranceResolver` | `resolveTolerance(recipeToleranceMg \| null, rule, targetMg)` → `toleranceMg` | Depends on `ToleranceRule` and `Quantity`. Determines the tolerance in force: a recipe tolerance always wins; when the recipe has none, the configured default rule applies, taking the **greater** of the rule's percentage of the target and the rule's absolute minimum. When the rule yields less than the minimum, the minimum is used. |
| `AcceptableRange` | `acceptableRange(targetMg, toleranceMg)` → `{ minMg, maxMg }` | Depends on `Quantity` only. Derives the inclusive band, clamping the lower bound at zero. |
| `WeightClassifier` | `classify(weightMg, target, scale, approachingPercent)` → `WeightResult` | Depends on `WeighingTarget`, `ScaleProfile` (for the resolution step and for scale-specific evaluation) and the approaching percentage. Produces the classification together with the hints and the surplus, so that the three can never be computed inconsistently with one another. |
| `SurplusCalculator` | `computeSurplus(weightMg, targetMg)` → `Surplus \| null` | Depends on `Quantity`. Computes the surplus amount and its percentage of the target; returns nothing when the reading is not `OVER`. |

### `WeightResult` — the composed output

The classifier returns a single composed value rather than three loose results:

| Property | Type | Meaning |
|---|---|---|
| `classification` | `WeightClassification` | `UNDER` \| `ACCEPTABLE` \| `OVER` |
| `hints` | `WeightHints` | Advisory flags; never changes the classification |
| `surplus` | `Surplus \| null` | Present only when the classification is `OVER` |

This composition is what makes the acceptance criterion "hints never change the three-state result"
(structurally true rather than merely tested): there is no code path that computes a hint and then
recomputes the classification.

## Repository Interfaces

| Repository | Entity | Methods |
|------------|--------|---------|
| (none) | - | This context stores nothing. It has no repository interfaces by design (the unit brief puts "any I/O, persistence" out of scope). The inputs it needs — the scale profile and the tolerance rule — are *configuration*, owned by unit 003 (station configuration), which holds it as data and passes it in as arguments. The shared kernel therefore has no dependency on the database, on unit 003, or on anything else beyond its own types. |

## Ubiquitous Language

| Term | Definition |
|------|------------|
| Quantity | An amount of material held as a whole number of milligrams, validated on construction. |
| Target | The amount that must be weighed, `targetMg`, in whole milligrams. |
| Tolerance | The permitted deviation from the target, `toleranceMg`, in whole milligrams, applied symmetrically. |
| Acceptable range | The inclusive band `[minMg, maxMg]` around the target. A reading inside it, including both edges, is acceptable. |
| Minimum / Maximum | The lower and upper edges of the acceptable range. |
| Classification | The three-state outcome of a reading: `UNDER`, `ACCEPTABLE` or `OVER`. |
| Under | A reading strictly below the acceptable range. More material is needed. |
| Acceptable | A reading within the acceptable range, inclusive of both edges. The weight may be confirmed. |
| Over | A reading strictly above the acceptable range. The material was poured past the target. |
| Tolerance rule | The configured default tolerance: a percentage of the target with an absolute minimum floor. Used only when the recipe specifies no tolerance. |
| Scale-specific evaluation | Evaluating a reading against a target using the *selected scale's* resolution and tolerance, so the same weight can classify differently on a different scale. |
| Resolution step | The smallest difference the selected scale can resolve, `resolutionMg`. Used to decide whether the target has been reached. |
| Target achieved | Hint: the reading is within one resolution step of the target. |
| Approaching | Hint: the reading is still `UNDER` but has reached the configured approaching percentage of the target (default 10%, from the mockup's 90% threshold). |
| Approaching percentage | The configured share of the target at which the approaching hint appears. A parameter, never a constant. |
| Surplus | How much material was poured past the target: an amount in milligrams and that amount as a percentage of the target. Present only for an `OVER` reading. |
| Scale profile | The behaviour of one scale: capacity, resolution and display decimals. Supplied by unit 003 as input. |
| Symmetric tolerance | The same tolerance applies below and above the target. Asymmetric tolerances are explicitly out of scope. |
| Clamped minimum | The lower edge of the acceptable range never goes below zero, however large the tolerance is. |
