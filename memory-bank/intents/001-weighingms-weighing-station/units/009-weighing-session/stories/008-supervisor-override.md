---
id: 008-supervisor-override
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 024-weighing-session
implemented: true
---

# Story: 008-supervisor-override

## User Story

**As a** supervisor
**I want** to authorise an out-of-tolerance weighing with a reason
**So that** a real exception is possible but always accountable

## Acceptance Criteria

- [ ] **Given** an operator PIN, **When** it is submitted for an override, **Then** it is refused
- [ ] **Given** an empty reason, **When** an override is submitted, **Then** it is refused
- [ ] **Given** a valid supervisor PIN and a reason, **When** the override is submitted, **Then** the weighing is confirmed with result OVERRIDDEN, the supervisor, reason and time
- [ ] **Given** an override, **When** it completes, **Then** an OVERRIDE audit event is stored
- [ ] **Given** an unsuccessful attempt, **When** it ends, **Then** it is never recorded as ACCEPTABLE

## Requirements

- FR-26 Supervisor override

## UI/UX Impact

The override form (supervisor PIN and reason); an overridden component is marked in the rail.

Mockup elements: E10 Surplus panel; E5 Component row (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: override
- authorize-supervisor

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Overrides appear on the summary and ticket.

## Dependencies

### Requires
- 009-weighing-session/006-gate-confirmation
- 002-operator-and-audit/003-supervisor-authorization
- 002-operator-and-audit/004-audit-event-trail

### Enables
- 010-supervision-and-reports/002-period-exception-report
- 011-weighingms-weighing-station-ui/009-overshoot-panel-and-override-form

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Override of an UNDER weight | Allowed, shown as such |

## Out of Scope

- Reasons catalogue.
