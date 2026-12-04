---
id: 012-completion-summary-and-review
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 026-weighing-session
implemented: true
---

# Story: 012-completion-summary-and-review

## User Story

**As a** weighing operator
**I want** a summary of the finished batch that I can open again later
**So that** I can review what was weighed

## Acceptance Criteria

- [x] **Given** a completed B-24187, **When** the summary is read, **Then** it shows required, actual and status per component, total dispensed, elapsed time, operator, overrides and write-back status
- [x] **Given** a WEIGHED batch is opened later, **When** it is viewed, **Then** the stored summary is shown read-only
- [x] **Given** the application is restarted, **When** the summary is read, **Then** the records are still there

## Requirements

- FR-31 Completion summary
- FR-32 Review completed batches

## UI/UX Impact

The summary list; WEIGHED batches open it read-only from the queue.

Mockup elements: E12 Summary list (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: summary

## Test Expectations

- API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Read model over the stored records.

## Dependencies

### Requires
- 009-weighing-session/011-complete-batch

### Enables
- 010-supervision-and-reports/001-supervisor-progress-view
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket
- 011-weighingms-weighing-station-ui/011-review-completed-batch

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch with an override | "All within tolerance" shows NO |

## Out of Scope

- History screen with filters (deferred).
