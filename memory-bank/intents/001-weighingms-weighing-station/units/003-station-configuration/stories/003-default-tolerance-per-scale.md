---
id: 003-default-tolerance-per-scale
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 005-station-configuration
implemented: true
---

# Story: 003-default-tolerance-per-scale

## User Story

**As a** system administrator
**I want** a default tolerance per scale (percentage with an absolute minimum)
**So that** components without a recipe tolerance still get a defined range

## Acceptance Criteria

- [ ] **Given** the seed, **When** the defaults are read, **Then** each scale has a percentage near 0.5% and a minimum
- [ ] **Given** a default is changed, **When** a component with no recipe tolerance is evaluated, **Then** the new default applies on the next evaluation

## Requirements

- FR-47 Configurable rules
- FR-19 Acceptable range

## UI/UX Impact

None.

## API Dependencies

- WeighingMS API: configuration read and update

## Test Expectations

- Unit tests; API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Placeholder values taken from the mockup (A-8).

## Dependencies

### Requires
- 003-station-configuration/001-scale-and-rule-configuration

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Percentage of zero | Rejected; the minimum must be positive |

## Out of Scope

- Per-dyestuff tolerance rules (UQ-4).
