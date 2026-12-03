---
id: 003-supervisor-authorization
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 004-operator-and-audit
implemented: true
---

# Story: 003-supervisor-authorization

## User Story

**As a** supervisor
**I want** to authorise a privileged action by entering my PIN at that moment
**So that** an exception always has a named, verified authoriser

## Acceptance Criteria

- [ ] **Given** a valid supervisor PIN, **When** I authorise an action, **Then** the action is allowed once and my identity is returned
- [ ] **Given** an operator's PIN, **When** it is submitted as a supervisor authorisation, **Then** it is refused
- [ ] **Given** a second privileged action, **When** it is attempted, **Then** a fresh PIN is required

## Requirements

- FR-42 Privileged actions
- FR-26 Supervisor override

## UI/UX Impact

Provides the check behind the override form.

## API Dependencies

- WeighingMS API: authorize-supervisor

## Test Expectations

- Vitest unit tests for the rule; API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

A failed attempt is logged without the PIN.

## Dependencies

### Requires
- 002-operator-and-audit/001-operator-sign-in

### Enables
- 009-weighing-session/008-supervisor-override

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Supervisor signed in as operator session | Still needs the fresh PIN |

## Out of Scope

- The override decision itself (unit 009).
