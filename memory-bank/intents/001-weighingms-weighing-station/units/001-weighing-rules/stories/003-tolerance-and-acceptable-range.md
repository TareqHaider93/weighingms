---
id: 003-tolerance-and-acceptable-range
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 002-weighing-rules
implemented: true
---

# Story: 003-tolerance-and-acceptable-range

## User Story

**As a** weighing operator
**I want** each chemical to have an explicit acceptable range around its target
**So that** a weight is never accepted just because it looks close

## Acceptance Criteria

- [ ] **Given** a target of 1.000 kg with a recipe tolerance of 0.010 kg, **When** the range is computed, **Then** it is 0.990 kg to 1.010 kg inclusive
- [ ] **Given** a component with no recipe tolerance, **When** the range is computed, **Then** the configured default for the selected scale is used
- [ ] **Given** a default of a percentage with an absolute minimum, **When** the percentage gives a smaller value than the minimum, **Then** the minimum is used

## Requirements

- FR-19 Acceptable range

## UI/UX Impact

Supplies the tolerance text and the range minimum and maximum, and the band on the progress bar.

Mockup elements: E7 Readout (3 cells); E8 Progress bar (see `ui-analysis.md` section 2).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests including the default-tolerance fallback
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Symmetric, inclusive at both ends (D-3). The target and the range are distinct values.

## Dependencies

### Requires
- 001-weighing-rules/001-quantities-in-milligrams

### Enables
- 001-weighing-rules/004-classify-weight
- 011-weighingms-weighing-station-ui/006-live-readout-and-band-bar

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Tolerance larger than the target | Lower bound is clamped at 0 |

## Out of Scope

- Asymmetric tolerances.
