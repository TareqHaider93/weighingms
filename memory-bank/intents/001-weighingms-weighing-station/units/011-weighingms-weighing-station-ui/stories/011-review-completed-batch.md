---
id: 011-review-completed-batch
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 030-weighingms-weighing-station-ui
implemented: true
---

# Story: 011-review-completed-batch

## User Story

**As a** lab / QA analyst
**I want** to open a finished batch read-only
**So that** I can check what was weighed

## Acceptance Criteria

- [ ] **Given** a WEIGHED batch in the queue, **When** it is chosen, **Then** its stored summary and ticket are shown
- [ ] **Given** the review, **When** it is shown, **Then** no weighing action is possible

## Requirements

- FR-32 Review completed batches

## UI/UX Impact

A WEIGHED batch opens the completion view without weighing controls.

Mockup elements: E12 Summary list; E13 Ticket (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: summary

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Reuses the completion view.

## Dependencies

### Requires
- 009-weighing-session/012-completion-summary-and-review
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch with PENDING write-back | Shows PENDING with Retry for a supervisor |

## Out of Scope

- History screen.
