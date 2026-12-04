---
id: 011-complete-batch
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 026-weighing-session
implemented: true
---

# Story: 011-complete-batch

## User Story

**As a** weighing operator
**I want** the batch completed once every component is weighed
**So that** the work is finished, written back and ticketed

## Acceptance Criteria

- [x] **Given** five of five components are weighed, **When** the last is confirmed, **Then** the session is COMPLETED, the batch becomes WEIGHED, write-back and printing are triggered
- [x] **Given** only four of five are weighed, **When** completion is attempted, **Then** it is refused by the UI and the API
- [x] **Given** OrgaTEX or the printer is down, **When** the batch completes, **Then** completion still succeeds with PENDING or print-failed states

## Requirements

- FR-30 Batch completion

## UI/UX Impact

The screen moves to Confirm and print after the last component.

Mockup elements: E12 Summary list (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: complete session
- OrgaTEX adapter
- Ticket

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Orchestrates units 005 and 007.

## Dependencies

### Requires
- 009-weighing-session/007-record-confirmed-weighing
- 005-orgatex-integration/002-post-consumption-idempotently
- 005-orgatex-integration/003-update-batch-status
- 005-orgatex-integration/004-pending-writeback-and-retry
- 007-ticket-and-printing/001-build-weighing-ticket
- 007-ticket-and-printing/002-print-ticket-with-retry

### Enables
- 009-weighing-session/012-completion-summary-and-review
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Last component overridden | Counts as weighed; the override is flagged |

## Out of Scope

- The summary read model (next story).
