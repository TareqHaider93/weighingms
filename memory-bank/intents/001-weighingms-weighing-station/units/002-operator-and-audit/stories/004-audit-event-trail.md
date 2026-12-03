---
id: 004-audit-event-trail
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 004-operator-and-audit
implemented: true
---

# Story: 004-audit-event-trail

## User Story

**As a** supervisor
**I want** every privileged or exceptional action recorded as an immutable event
**So that** I can reconstruct what happened and who did it

## Acceptance Criteria

- [ ] **Given** an override, quit, reprint or calibration block occurs, **When** it completes, **Then** one event with type, actor, detail and time exists
- [ ] **Given** a stored event, **When** an update or delete is attempted, **Then** it is impossible
- [ ] **Given** events of several types, **When** they are queried by type and date, **Then** only matching events are returned

## Requirements

- FR-43 Audit trail
- NFR-10

## UI/UX Impact

None directly; events appear in the period report.

## API Dependencies

- WeighingMS API: audit query (supervisor)

## Test Expectations

- Vitest unit tests; API tests including the absence of update and delete
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Event types: OVERRIDE, ABANDON, REPRINT, CALIBRATION_BLOCK.

## Dependencies

### Requires
- 002-operator-and-audit/001-operator-sign-in

### Enables
- 007-ticket-and-printing/003-reprint-ticket
- 009-weighing-session/008-supervisor-override
- 009-weighing-session/009-quit-component
- 010-supervision-and-reports/002-period-exception-report

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Event write fails | The triggering action is refused, so nothing happens unaudited |

## Out of Scope

- Audit export (deferred).
