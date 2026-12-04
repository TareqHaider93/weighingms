---
id: 001-supervisor-progress-view
unit: 010-supervision-and-reports
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 032-supervision-and-reports
implemented: true
---

# Story: 001-supervisor-progress-view

## User Story

**As a** supervisor
**I want** to see batches in progress and completed without being at the station
**So that** I can follow the dyehouse

## Acceptance Criteria

- [ ] **Given** a SUPERVISOR session, **When** the progress view is requested, **Then** WEIGHING and WEIGHED batches are listed with n of N and write-back status
- [ ] **Given** an OPERATOR session, **When** the view is requested, **Then** it is refused

## Requirements

- FR-45 Supervisor progress view

## UI/UX Impact

A supervisor screen listing batches with n of N progress and write-back status.

## API Dependencies

- WeighingMS API: progress (supervisor)

## Test Expectations

- API tests including role refusal
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Read-only.

## Dependencies

### Requires
- 009-weighing-session/012-completion-summary-and-review
- 002-operator-and-audit/002-role-guard-and-session-expiry

### Enables
- 011-weighingms-weighing-station-ui/013-supervisor-screens

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| No batches in progress | Empty list |

## Out of Scope

- Live push updates.
