---
id: 002-period-exception-report
unit: 010-supervision-and-reports
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 032-supervision-and-reports
implemented: true
---

# Story: 002-period-exception-report

## User Story

**As a** supervisor
**I want** a report of tolerance failures and overrides over a period
**So that** I can spot problems and review exceptions

## Acceptance Criteria

- [ ] **Given** a date range containing one override, **When** the report is requested, **Then** it lists exactly that override with batch, chemical, operator, supervisor and reason
- [ ] **Given** a range with none, **When** the report is requested, **Then** an empty report is returned

## Requirements

- FR-46 Period report

## UI/UX Impact

A supervisor report screen with a date range.

## API Dependencies

- WeighingMS API: period report (supervisor)

## Test Expectations

- API tests; unit tests for the query
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Built from records and audit events.

## Dependencies

### Requires
- 009-weighing-session/008-supervisor-override
- 002-operator-and-audit/004-audit-event-trail

### Enables
- 011-weighingms-weighing-station-ui/013-supervisor-screens

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Range spanning midnight boundaries | Inclusive dates in station local time |

## Out of Scope

- Export to file.
