---
id: 001-quantities-in-milligrams
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T12:56:46Z'
assigned_bolt: 001-weighing-rules
implemented: true
---

# Story: 001-quantities-in-milligrams

## User Story

**As a** developer
**I want** every weight held as integer milligrams, with kg display text derived from the scale's resolution
**So that** no floating-point error can change a weighing decision

## Acceptance Criteria

- [ ] **Given** a value of 94.0 g, **When** it is converted, **Then** it is stored as 94000 mg
- [ ] **Given** 94000 mg on the Precision Scale, **When** it is formatted, **Then** the text is "0.0940 kg"
- [ ] **Given** 24000000 mg on the Heavy-Duty Scale, **When** it is formatted, **Then** the text is "24.000 kg"
- [ ] **Given** a negative or non-integer milligram value, **When** a quantity is created, **Then** it is rejected

## Requirements

- D-1
- NFR-03

## UI/UX Impact

Supplies the kg display text used on every screen (4 decimals on the Precision Scale, 3 on the Heavy-Duty Scale).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests, written first
- Rounding and boundary cases
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Value object in `src/shared`; names carry the unit suffix (coding standard).

## Dependencies

### Requires
- None

### Enables
- 001-weighing-rules/003-tolerance-and-acceptable-range
- 001-weighing-rules/004-classify-weight

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Value larger than the safe integer range | Rejected |

## Out of Scope

- Unit choice by the operator (always kg, D-1).
