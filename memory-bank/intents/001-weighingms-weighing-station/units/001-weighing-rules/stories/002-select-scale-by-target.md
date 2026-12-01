---
id: 002-select-scale-by-target
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T12:56:46Z'
assigned_bolt: 001-weighing-rules
implemented: true
---

# Story: 002-select-scale-by-target

## User Story

**As a** weighing operator
**I want** the system to choose the scale from the chemical's target quantity
**So that** I never have to decide which scale to use

## Acceptance Criteria

- [ ] **Given** a target of 1.500 kg, **When** the scale is selected, **Then** it is the Precision Scale
- [ ] **Given** a target of 5.000 kg, **When** the scale is selected, **Then** it is the Heavy-Duty Scale
- [ ] **Given** a target of exactly 3.000 kg, **When** the scale is selected, **Then** it is the Precision Scale
- [ ] **Given** a target of 3.001 kg, **When** the scale is selected, **Then** it is the Heavy-Duty Scale
- [ ] **Given** the configured threshold is 4 kg, **When** a 3.500 kg target is selected, **Then** it is the Precision Scale

## Requirements

- FR-11 Automatic scale selection

## UI/UX Impact

Provides the value shown in the "Scale selected / automatic" badge and in each recipe row.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests including both sides of the threshold
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Net target only (D-2, assumption A-4).

## Dependencies

### Requires
- None

### Enables
- 003-station-configuration/001-scale-and-rule-configuration
- 009-weighing-session/005-enforce-automatic-scale
- 011-weighingms-weighing-station-ui/004-recipe-rail

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Target of 0 or less | Rejected |

## Out of Scope

- Supervisor manual reselection (deferred).
