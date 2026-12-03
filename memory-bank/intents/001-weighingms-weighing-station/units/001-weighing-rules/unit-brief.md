---
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: ddd-construction-bolt
phase: inception
status: complete
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Weighing Rules (shared kernel)

## Purpose
The single, pure source of truth for how a weight is turned into a decision: quantities, scale selection, tolerance range and classification. Shared by the API and the UI so both always agree.

## Scope
### In Scope
- Quantity value type: integer milligrams, conversion to and from kg, formatting with decimals per scale resolution (D-1)
- Scale selection from net target against a configurable threshold (D-2)
- Acceptable range from target and tolerance, inclusive (D-3)
- Classification UNDER / ACCEPTABLE / OVER (D-4)
- Hints: Target achieved, Approaching (D-4)
- Surplus calculation (amount and percent of target)
### Out of Scope
- Reading or storing configuration (003), any I/O, persistence, HTTP, UI rendering

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-11 | Automatic scale selection | Must |
| FR-12 | Scale-specific evaluation | Must |
| FR-19 | Acceptable range | Must |
| FR-20 | Classification | Must |
| FR-21 | Visual hints | Should |

Supporting: FR-17, FR-22, FR-28 (display and surplus use these functions). NFR-03 and NFR-04 are owned here.

## Domain Concepts
### Key Entities (value objects)
| Entity | Description | Attributes |
|--------|-------------|------------|
| Quantity | An amount of material | integer milligrams |
| ScaleProfile | Behaviour of one scale | name, capacityMg, resolutionMg, displayDecimals |
| ToleranceRule | How to get tolerance when the recipe has none | percentage, minimumMg |
| WeighingTarget | What must be weighed | targetMg, toleranceMg, minMg, maxMg |
| WeightResult | Outcome of a reading | result (UNDER / ACCEPTABLE / OVER), hints, surplusMg |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| selectScale | Choose Precision or Heavy-Duty | targetMg, thresholdMg, profiles | ScaleProfile |
| resolveTolerance | Recipe tolerance or configured default | recipe toleranceMg, ToleranceRule, targetMg | toleranceMg |
| acceptableRange | Inclusive min and max | targetMg, toleranceMg | minMg, maxMg |
| classify | Classify a reading | weightMg, WeighingTarget, ScaleProfile, approachingPercent | WeightResult |
| formatKg | Display text | Quantity, ScaleProfile | string |

## Story Summary

- **Total Stories**: 5
- **Must Have**: 4
- **Should Have**: 1
- **Could Have**: 0

### Stories

- [x] **001-quantities-in-milligrams**: quantities in milligrams - Must - Complete
- [x] **002-select-scale-by-target**: select scale by target - Must - Complete
- [ ] **003-tolerance-and-acceptable-range**: tolerance and acceptable range - Must - Planned
- [ ] **004-classify-weight**: classify weight - Must - Planned
- [ ] **005-hints-and-surplus**: hints and surplus - Should - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 012-project-foundation | Workspace, tooling and test setup (bolt 034) |
### Depended By
003, 004, 005, 006, 007, 008, 009, 010, 011 (everything that handles a quantity).
### External Dependencies
None.

## Technical Context
- Location: `src/shared`, TypeScript, no runtime dependencies (tech-stack, coding-standards).
- No I/O. Pure functions and immutable value objects; no `Date.now()`, no randomness.
- Names carry units (`targetMg`, `toleranceMg`).

## Constraints
- Integer arithmetic only; no floating point for quantities (NFR-03).
- Both band edges inclusive. Thresholds, capacities, percentages are inputs, never constants.

## Success Criteria
### Functional
- [ ] 1.500 kg selects Precision; 5.000 kg selects Heavy-Duty; 3.000 kg selects Precision; 3.001 kg selects Heavy-Duty
- [ ] Yellow RGB (94.0 g, +/-0.5 g): 93.4 UNDER, 93.5 / 94.0 / 94.5 ACCEPTABLE, 94.6 OVER
- [ ] PDF example (1.000 kg, +/-0.010 kg): 0.980 UNDER, 0.995 / 1.000 / 1.008 ACCEPTABLE, 1.020 OVER
- [ ] Hints never change the three results
### Non-Functional
- [ ] 100% statement and branch coverage (NFR-04)
### Quality
- [ ] Written test-first; reviewed

## Planned Bolts

- **001-weighing-rules** (DDD): 001-quantities-in-milligrams, 002-select-scale-by-target. Model the quantity and scale profile value objects and the automatic scale selection rule.
- **002-weighing-rules** (DDD): 003-tolerance-and-acceptable-range, 004-classify-weight, 005-hints-and-surplus. Model tolerance, classification, hints and surplus.

## Notes
Known limitation (A-4): scale capacity is treated as net of container tare.
