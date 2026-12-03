---
id: 004-classify-weight
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 002-weighing-rules
implemented: true
---

# Story: 004-classify-weight

## User Story

**As a** weighing operator
**I want** each reading classified as underweight, acceptable or overweight
**So that** I can tell at a glance whether to add more, stop, or confirm

## Acceptance Criteria

- [ ] **Given** Yellow RGB 94.0 g +/-0.5 g, **When** 93.4 g is read, **Then** the result is UNDER
- [ ] **Given** Yellow RGB 94.0 g +/-0.5 g, **When** 93.5, 94.0 or 94.5 g is read, **Then** the result is ACCEPTABLE
- [ ] **Given** Yellow RGB 94.0 g +/-0.5 g, **When** 94.6 g is read, **Then** the result is OVER
- [ ] **Given** the PDF example 1.000 kg +/-0.010 kg, **When** 0.980 / 0.995 / 1.000 / 1.008 / 1.020 kg are read, **Then** the results are UNDER / ACCEPTABLE / ACCEPTABLE / ACCEPTABLE / OVER
- [ ] **Given** two scale configurations with different resolution or tolerance, **When** the same weight is classified, **Then** the result can differ

## Requirements

- FR-20 Classification
- FR-12 Scale-specific evaluation

## UI/UX Impact

Drives the number colour, bar colour, status line and whether Confirm is available.

Mockup elements: E7 Readout (3 cells); E9 Status line (see `ui-analysis.md` section 2).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests; workbook cases 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g; PDF 1.000 kg example
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Integer-milligram comparison only. 100% statement and branch coverage.

## Dependencies

### Requires
- 001-weighing-rules/001-quantities-in-milligrams
- 001-weighing-rules/003-tolerance-and-acceptable-range

### Enables
- 001-weighing-rules/005-hints-and-surplus
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/007-status-messages-and-indicators

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Reading of 0 mg | UNDER |

## Out of Scope

- Hints (see the next story).
