---
id: 009-overshoot-panel-and-override-form
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 029-weighingms-weighing-station-ui
implemented: true
---

# Story: 009-overshoot-panel-and-override-form

## User Story

**As a** supervisor
**I want** an overshoot panel and an override form
**So that** an excessive weighing is handled in the open

## Acceptance Criteria

- [ ] **Given** the result is OVER, **When** the screen is shown, **Then** the surplus panel shows the surplus and no recalculated targets
- [ ] **Given** Supervisor override is pressed, **When** the form opens, **Then** it requires a supervisor PIN and a reason
- [ ] **Given** an override succeeds, **When** it completes, **Then** the component shows as OVERRIDDEN

## Requirements

- FR-26 Supervisor override
- FR-28 Overshoot handling

## UI/UX Impact

The surplus panel (amount and percent only) and a Supervisor override form (PIN, reason).

Mockup elements: E10 Surplus panel; E11 Action keys (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: override

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

The mockup's recalculation table is not adopted (D-13).

## Dependencies

### Requires
- 009-weighing-session/008-supervisor-override
- 009-weighing-session/010-block-overshoot-and-report-surplus

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Operator PIN entered | Refused with a clear message |

## Out of Scope

- Compensation display (after Step 24).
