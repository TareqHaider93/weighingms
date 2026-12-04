---
id: 005-enforce-automatic-scale
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 022-weighing-session
implemented: true
---

# Story: 005-enforce-automatic-scale

## User Story

**As a** supervisor
**I want** the server to reject any scale other than the one the rule selects
**So that** scale choice cannot be tampered with

## Acceptance Criteria

- [ ] **Given** Yellow RGB requires the Precision Scale, **When** a confirmation names the Heavy-Duty Scale, **Then** it is refused
- [ ] **Given** the weighing screen, **When** it is inspected, **Then** it has no scale-change control

## Requirements

- FR-14 No manual scale choice

## UI/UX Impact

No control exists to change the scale.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: confirm

## Test Expectations

- API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Uses the rule from unit 001.

## Dependencies

### Requires
- 009-weighing-session/002-select-chemical
- 001-weighing-rules/002-select-scale-by-target

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/005-weighing-header-and-preconditions

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Threshold changed mid-session | Applies on next selection of the component |

## Out of Scope

- Supervisor reselection (deferred).
