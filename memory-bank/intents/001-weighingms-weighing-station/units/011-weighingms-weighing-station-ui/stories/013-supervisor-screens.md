---
id: 013-supervisor-screens
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 033-weighingms-weighing-station-ui
implemented: true
---

# Story: 013-supervisor-screens

## User Story

**As a** supervisor
**I want** a progress view and a period report
**So that** I can follow the dyehouse and review exceptions

## Acceptance Criteria

- [x] **Given** a SUPERVISOR session, **When** the progress view opens, **Then** batches show n of N and write-back status
- [x] **Given** a date range, **When** the report is requested, **Then** overrides and failures are listed with reasons
- [x] **Given** an OPERATOR session, **When** the screens are requested, **Then** they are not offered

## Requirements

- FR-45 Supervisor progress view
- FR-46 Period report

## UI/UX Impact

Two supervisor-only screens in the mockup's style: batch progress and the exception report with a date range.

## API Dependencies

- WeighingMS API: progress, period report

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

New screens; none in the mockup.

## Dependencies

### Requires
- 010-supervision-and-reports/001-supervisor-progress-view
- 010-supervision-and-reports/002-period-exception-report

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| No data in the range | Empty state |

## Out of Scope

- Export.
