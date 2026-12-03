---
unit: 001-weighing-rules
bolt: 002-weighing-rules
stage: design
status: complete
updated: 2026-12-03T16:08:00Z
---

# Technical Design - Weighing Rules (tolerance, classification, hints, surplus)

## Architecture Pattern

**Functional core with a shared kernel.** This unit does not introduce a new architectural pattern; it
extends the one established by bolt 001.

The domain model is a set of **pure functions over immutable value objects**. There are no classes with
state, no services with dependencies, no interfaces to bind and no framework to invert. The functions are
exported from the package and called directly by both the API and the UI.

This is deliberately **not** hexagonal/clean architecture applied at the domain level. A pure kernel needs
no ports and adapters: there is no I/O to invert. The layered diagram below is shown for consistency with
the API's own structure, but this unit lives entirely in the **Domain** band.

**Rationale:**

- The unit brief forbids I/O, persistence, HTTP and UI rendering. There is nothing to invert.
- The coding standard requires 100% statement and branch coverage on `src/shared`. Pure functions make that
  target reachable without mocks, and without the mock strategy that the standard otherwise forbids.
- The same code decides server-side (FR-20, confirmation gate) and client-side (FR-21, readout colour). A
  pure function is trivially callable from both, and cannot drift between them.

### Extending the existing package, not a new one

The code lives in `src/shared/src/weighing-rules/`, alongside bolt 001's `quantity.ts`,
`decimal-input.ts`, `kilogram-format.ts`, `scale-profile.ts` and `scale-selection.ts`. Bolt 002 adds new
modules beside them and extends the barrel `src/shared/src/index.ts`.

Rationale: `src/shared` is already declared as the home of "quantity/tolerance/scale logic" by the coding
standard's file-organization section. Splitting tolerance into a separate package would contradict the
standard and split the shared kernel across two packages for no benefit.

### Module boundary

New modules, each cohesive and independently testable:

| Module | Responsibility |
|---|---|
| `tolerance-rule.ts` | `ToleranceRule` value object: percentage + absolute minimum |
| `weighing-target.ts` | `WeighingTarget` aggregate root: target, tolerance and the derived inclusive band |
| `weight-classification.ts` | The three-state `WeightClassification` enum and `WeightResult` composition |
| `weight-hints.ts` | `WeightHints` advisory flags |
| `surplus.ts` | `Surplus` value object |
| `weight-classifier.ts` | The composing service: `classify`, plus `resolveTolerance` and `computeSurplus` |

The existing `errors.ts` is extended with the new error constructors rather than a new error module, so
all shared-kernel failures live in one place.

## Layer Structure

```text
┌─────────────────────────────┐
│      Presentation           │  API (unit 009) / UI (unit 011)
│                             │  call classify() and render the result
├─────────────────────────────┤
│      Application            │  (not used by this unit)
├─────────────────────────────┤
│        Domain               │  ← THIS UNIT
│   src/shared/src/weighing-  │
│   rules/                    │
│   tolerance-rule             │
│   weighing-target            │
│   weight-classification      │
│   weight-hints               │
│   surplus                    │
│   weight-classifier          │
├─────────────────────────────┤
│     Infrastructure          │  (none — no I/O, no persistence)
└─────────────────────────────┘
```

## API Design

**No HTTP endpoints are added by this bolt.** The unit brief places HTTP out of scope.

The public surface is the TypeScript module surface, consumed by the API (unit 009) and the UI (unit 011):

| Export | Signature | Purpose |
|---|---|---|
| `createToleranceRule` | `(input: ToleranceRuleInput) => ToleranceRule` | Validate and freeze a default-tolerance rule |
| `createWeighingTarget` | `(input: WeighingTargetInput) => WeighingTarget` | Build a target; derives the band |
| `resolveTolerance` | `(recipeToleranceMg: Quantity \| null, rule: ToleranceRule, targetMg: Quantity) => Quantity` | Tolerance in force: recipe wins, else the rule |
| `acceptableRange` | `(targetMg: Quantity, toleranceMg: Quantity) => { minMg: Quantity; maxMg: Quantity }` | The inclusive band, lower bound clamped at zero |
| `classify` | `(weightMg: Quantity, target: WeighingTarget, scale: ScaleProfile, approachingPercent: number) => WeightResult` | The single entry point that produces the decision. `approachingPercent` is the *gap below target* that still counts as approaching: FR-21 defines the threshold as `target * (1 - approachingPercent)`, so the default `10` means "approaching once the reading reaches 90% of the target". |
| `computeSurplus` | `(weightMg: Quantity, targetMg: Quantity) => Surplus \| null` | Surplus amount and percentage; `null` unless `OVER` |

### `classify` is the single public entry point

The API and the UI both call `classify` rather than assembling the pieces themselves. This is the
mechanism that satisfies the story-005 criterion "the three-state result is unchanged by hints":
classification, hints and surplus are produced by one call, so a caller cannot compute a hint against a
different target than the one it classified.

`resolveTolerance`, `acceptableRange` and `computeSurplus` are exported for unit 009 and unit 003 to
compose their own inputs (a session needs the tolerance to store on the weighing record; the UI needs the
range to draw the band), but they are also used internally by `classify`.

### Deliberate API decision: `classify` takes the scale, not the tolerance

`classify` receives a `ScaleProfile` rather than a resolved tolerance. Two reasons:

1. **FR-12, scale-specific evaluation.** The scale's `resolutionMg` is needed for the "target achieved"
   hint ("within one scale resolution step of the target"). Passing only a tolerance would lose it.
2. **A single source of truth.** If the caller resolved the tolerance and passed it in, the API and the UI
   could resolve it differently and classify the same reading differently — exactly the failure the
   shared kernel exists to prevent.

The resolved tolerance still reaches the caller through `target.toleranceMg`, so nothing is lost.

### Data flow

```text
recipe tolerance (optional) ─┐
                             ├─> resolveTolerance ─> createWeighingTarget ─> target
tolerance rule + target ─────┘                                                   │
                                                                                 v
weight reading ──> classify(weight, target, scale, approachingPercent) ──> WeightResult
                                                                                 │
                                            ┌────────────────────────────────────┤
                                            v                                    v
                                   WeightClassification              WeightHints + Surplus
```

## Data Persistence

**Nothing is persisted by this bolt.** The unit brief forbids I/O.

| Table | Columns | Relationships |
|-------|---------|---------------|
| (none) | - | - |

The tolerance rule and the approaching percentage are **configuration**, owned by unit 003 (station
configuration), which will hold them in its own collections and pass them into `classify` as arguments.
Unit 003's bolt 005 covers "scale and rule configuration" and "default tolerance per scale"; this bolt
only defines the *shape* the rule must have.

The weighing record that will eventually store a confirmed weight, its tolerance and its classification is
owned by unit 009.

## Security Design

**No security concern is introduced by this bolt.** The unit has no identity, no session, no data at rest
and no network surface.

| Concern | Approach |
|---|---|
| Authentication | Not applicable — no endpoint, no user-facing operation. The API that calls this unit is authenticated by unit 002. |
| Authorization | Not applicable — the functions are pure and hold no capability. Who may confirm a weighing is decided by unit 009. |
| Data Encryption | Not applicable — nothing is stored. |
| Input validation | **The only security-relevant concern.** All input is validated at the boundary by the validating factories. A caller cannot construct a `WeighingTarget` whose band contradicts its tolerance, and cannot construct a `ToleranceRule` with a negative percentage. Invalid input throws `AppError` with HTTP 400 and a machine-readable code — never a silent coercion. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| **NFR-03 — no floating point for quantities** | All decision arithmetic is integer milligrams. The **only** floating-point value in the whole module is `Surplus.percentOfTarget`, which is a display value, never an input to a decision — it is computed *after* the classification is known. `targetMg`, `toleranceMg`, `minMg`, `maxMg`, `weightMg`, `resolutionMg` and `amountMg` are all `Quantity` (integer). |
| **NFR-04 — 100% statement and branch coverage on `src/shared`** | Pure functions with no I/O need no mocks. Every branch is enumerable: the band edges, the clamp, the percentage-vs-minimum comparison, the three classifications, the two hints. The test plan enumerates each. |
| **Performance** | Every function is O(1) with no allocation beyond the returned value object. `classify` performs a handful of integer comparisons. No memoisation is needed or wanted (the inputs are tiny and the calls are not hot enough to justify caching complexity). |
| **Scalability** | Stateless by construction: no module-level mutable state, so any number of concurrent callers is safe, and the module can be used from multiple processes without coordination. |
| **Reliability** | Deterministic: the same inputs always give the same output. No clock, no randomness, no floating-point drift. The result of `classify` is a single frozen object, so a caller cannot observe it half-updated. |

### Rounding rules

> **Recorded as ADR-2** (`adr-2-tolerance-derivation-and-rounding.md`). The rules below are the
> substance of that decision; the ADR additionally records the alternatives that were rejected and
> the reasoning for the asymmetry between them.

Two derived values need an explicit, documented rounding decision:

**1. `Surplus.percentOfTarget` — rounded to 2 decimal places.**

Story 005 requires +2.4 g to be reported as **2.55%** of a 94.0 g target. `2400 / 94000 * 100` is
`2.553191489361702…`, which is not representable exactly and cannot be produced by integer arithmetic.

- The **amount** is exact: `amountMg = weightMg - targetMg` in whole milligrams (2400).
- The **percentage** is rounded to 2 decimal places: `2.55`.
- Rounding is **half-up** on the scaled integer, computed as
  `Math.round((amountMg * 10000) / targetMg) / 100`, i.e. the ratio is scaled by 10 000 first so the
  rounding happens once, on an integer division, rather than accumulating floating-point error.
- The percentage is a **display value only**. It never feeds back into a decision, so its rounding can
  never change a classification.

`percentOfTarget` is deliberately typed as `number` rather than `Quantity`: it is not a quantity of
material, it is a ratio. Naming it `...Mg` would be wrong, and branding it as a Quantity would be wrong.

**2. `resolveTolerance` — the greater of the rule's percentage and the rule's minimum.**

Story 003 states: *"Given a default of a percentage with an absolute minimum, when the percentage gives a
smaller value than the minimum, then the minimum is used."* The mirror case — the percentage giving a
**larger** value than the minimum — is not stated explicitly.

**Decision: the tolerance is the greater of the two.** `max(round(targetMg * percentage / 100), minimumMg)`.

Rationale: a rule whose stated absolute minimum could be exceeded by its own percentage computation
would be incoherent — the minimum would not be a floor at all. Taking the maximum makes the minimum a true
floor, which is what "absolute minimum" means. The story's stated case (percentage smaller than minimum →
use the minimum) is satisfied identically under either reading, so this decision adds no risk against the
written criteria.

The percentage is computed in integer arithmetic as
`(targetMg * percentage + 50) / 100` (rounded half-up to whole milligrams), because a tolerance of a
fraction of a milligram is not representable and not meaningful.

### The approaching threshold, and how it is parameterised

FR-21 defines the approaching hint as showing *"while UNDER and at or above target multiplied by (1 minus a
configurable percentage, default 10%)"*. The threshold is therefore:

```text
approachingThresholdMg = targetMg * (1 - approachingPercent / 100)
```

With the default `approachingPercent = 10`, the threshold is **90% of the target**, so a reading at 91% of
the target is at or above the threshold and shows "Approaching" — which is exactly story 005's acceptance
criterion ("a weight at 91% of target shows Approaching while still UNDER").

The parameter is the **gap below target** (10 = "the last 10% below target counts as approaching"), not the
percentage that counts as approaching. This matters: reading it the other way round would make the default
mean "approaching at 10% of target", which is nonsense.

**Verified against the story-005 scenario:** target 94 000 mg ±500 mg → band 93 500–94 500 mg. A 91%
reading of 85 540 mg is below the band, so it is `UNDER`, and 85 540 ≥ 94 000 × 0.90 = 84 600, so it is
also at or above the approaching threshold. Both conditions hold, and the hint shows. ✓

The threshold is computed in integer arithmetic as
`(targetMg * (100 - approachingPercent)) / 100`, rounded **down** to whole milligrams, so the threshold is
never above the true value and a reading exactly at the boundary is still approaching.

`approachingPercent` is validated as a whole number from 0 to 100. A value of 0 would make the threshold
equal the target, so only a reading exactly at the target could be "approaching" — allowed, though
degenerate.

### Consistency note on the two "rounding" rules

- `percentOfTarget` is computed *after* classification and never read back.
- The tolerance rounding happens *before* the band is derived, so the band and the classification always
  agree with each other and with the stored tolerance.

## Error Handling

Expected outcomes are **values**, not exceptions. Underweight and overweight are normal results of
weighing. Only invalid input throws.

| Error Type | Code | Response |
|------------|------|----------|
| Negative or non-integer tolerance | `INVALID_TOLERANCE` | 400 — `{ "error": { "code": "INVALID_TOLERANCE", "message": "...", "details": { "reason": "..." } } }` |
| Tolerance rule with a negative percentage or minimum | `INVALID_TOLERANCE_RULE` | 400 |
| Target of zero milligrams | `INVALID_TARGET` | 400 — *reuses the existing constructor from bolt 001* |
| Approaching percentage outside 0–100 | `INVALID_APPROACHING_PERCENT` | 400 |
| Scale whose resolution exceeds the difference being measured | `INVALID_SCALE_RESOLUTION` | 400 |

All errors follow the existing pattern in `src/shared/src/weighing-rules/errors.ts`: an `AppError` with
HTTP status 400, a machine-readable code, a short operator-safe message and a `details` object holding
only numbers and short reasons — never free text from the caller.

**Reuse note:** `invalidTarget` already exists from bolt 001 and is reused unchanged rather than
duplicated.

**Not an error:** a reading of 0 mg classifies as `UNDER` (story 004's edge case). Zero is a valid
reading, not invalid input.

## External Dependencies

**None.** This unit depends on nothing outside `src/shared` itself, and on no runtime package.

| Service | Purpose | Integration |
|---|---|---|
| (none) | - | - |

The module imports only from its own package: `quantity.ts` (the `Quantity` brand and factory),
`scale-profile.ts` (the `ScaleProfile` type) and `errors.ts`.

**No new runtime dependencies are added.** The unit brief and the tech-stack standard both require the
shared package to stay free of runtime dependencies, and nothing in this design needs any.

## Build and Test Plan

### Commands (per the project's "human gate" rule)

Unit-test approval is covered by the plan approval for this bolt; Playwright, builds, Docker, dependency
installs and dev servers always need a separate request.

| Purpose | Command |
|---|---|
| Unit tests (shared + api) | `pnpm test` |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Format check | `pnpm format:check` |
| Coverage | `pnpm test:coverage` |

### Test placement

Tests sit next to the code as `*.test.ts`, matching bolt 001's convention:
`src/shared/src/weighing-rules/<module>.test.ts`.

### Test matrix

**`acceptableRange` / `createWeighingTarget`**

- Target 1 000 000 mg (1.000 kg), tolerance 10 000 mg (0.010 kg) → range 990 000 – 1 010 000 inclusive
- Target 94 000 mg, tolerance 500 mg → range 93 500 – 94 500 inclusive
- Tolerance larger than the target → lower bound clamped at 0
- Zero tolerance → range equals the target exactly (min = max = target)
- Negative tolerance → `INVALID_TOLERANCE`
- Non-integer tolerance → `INVALID_TOLERANCE`
- Target of zero → `INVALID_TARGET`

**`resolveTolerance`**

- Recipe tolerance present → the recipe tolerance is used, the rule is ignored
- No recipe tolerance, rule percentage 2%, target 1 000 000 mg → 20 000 mg
- No recipe tolerance, rule minimum larger than the percentage result → the **minimum** is used
- No recipe tolerance, rule percentage larger than the minimum → the **percentage** result is used
- Recipe tolerance of zero → the zero recipe tolerance is used (a recipe may deliberately specify no
  tolerance; it is not the same as "no recipe tolerance")

**`classify` — workbook cases (target 94.0 g ±0.5 g)**

| Reading | Expected |
|---|---|
| 93 400 mg (93.4 g) | `UNDER` |
| 93 500 mg (93.5 g) | `ACCEPTABLE` |
| 94 000 mg (94.0 g) | `ACCEPTABLE` |
| 94 500 mg (94.5 g) | `ACCEPTABLE` |
| 94 600 mg (94.6 g) | `OVER` |

**`classify` — PDF cases (target 1.000 kg ±0.010 kg)**

| Reading | Expected |
|---|---|
| 980 000 mg (0.980 kg) | `UNDER` |
| 995 000 mg (0.995 kg) | `ACCEPTABLE` |
| 1 000 000 mg (1.000 kg) | `ACCEPTABLE` |
| 1 008 000 mg (1.008 kg) | `ACCEPTABLE` |
| 1 020 000 mg (1.020 kg) | `OVER` |

**`classify` — other criteria**

- Reading of 0 mg → `UNDER`
- The same weight on two scales with different resolution → the result can differ (FR-12)
- Hints never change the classification: for every case above, the classification is asserted alongside
  the hints

**`computeSurplus`**

- Target 94 000 mg, reading 96 400 mg → amount 2 400 mg, percent 2.55
- Not `OVER` → `null`
- Reading exactly at the target → `null` (not `OVER`)
- Target of zero → rejected upstream by `INVALID_TARGET`, so `computeSurplus` never divides by zero

**`WeightHints`**

- Target achieved: reading within one `resolutionMg` of the target → flagged
- Target achieved: reading further than one resolution step from the target → not flagged
- Approaching: reading at 91% of the target and still `UNDER` → flagged.
  *Verified scenario*: target 94 000 mg ±500 mg → band 93 500–94 500 mg; a 91% reading of 85 540 mg is
  below the band, so it is `UNDER` and the approaching hint applies. (Note that the approaching hint only
  has meaning when the tolerance is narrow relative to the target — with a wide tolerance the band reaches
  down past 91% and the reading would be `ACCEPTABLE` instead, in which case no approaching hint is
  correct, because "approaching" describes a reading that is still short of the target.)
- Approaching: reading `ACCEPTABLE` or `OVER` → never flagged
- Approaching: reading exactly at the lower band edge → `ACCEPTABLE`, no approaching hint (story 005's
  edge case)

### Coverage target

100% statements and branches on the new modules, per NFR-04 and the coding standard.
