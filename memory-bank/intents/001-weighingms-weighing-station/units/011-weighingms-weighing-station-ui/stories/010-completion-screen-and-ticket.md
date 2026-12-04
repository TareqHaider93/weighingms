---
id: 010-completion-screen-and-ticket
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 030-weighingms-weighing-station-ui
implemented: true
---

# Story: 010-completion-screen-and-ticket

## User Story

**As a** weighing operator
**I want** a completion screen with the summary, write-back status and ticket
**So that** I can finish and send the container on

## Acceptance Criteria

- [ ] **Given** B-24187 is complete, **When** the screen opens, **Then** the summary lists components, all-within-tolerance, total, elapsed time and operator from the records
- [ ] **Given** write-back succeeds or is pending, **When** the screen is shown, **Then** it shows CONFIRMED with time, or PENDING with a Retry
- [ ] **Given** Print ticket is pressed, **When** it completes, **Then** the ticket preview and print status are shown
- [ ] **Given** Next batch is pressed, **When** it completes, **Then** the queue is shown

## Requirements

- FR-30 Batch completion
- FR-31 Completion summary
- FR-33 OrgaTEX write-back and status
- FR-35 Ticket generation
- FR-37 Ticket reprint

## UI/UX Impact

"Batch weighed" panel and summary list, ticket preview, Print ticket (F1), Reprint, Next batch (F3).

Mockup elements: E12 Summary list; E13 Ticket; E14 Done actions (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: summary, ticket, print, retry write-back

## Test Expectations

- Component tests; Playwright (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Nothing on this screen is static text (the mockup's is).

## Dependencies

### Requires
- 009-weighing-session/011-complete-batch
- 009-weighing-session/012-completion-summary-and-review
- 005-orgatex-integration/002-post-consumption-idempotently
- 005-orgatex-integration/004-pending-writeback-and-retry
- 007-ticket-and-printing/001-build-weighing-ticket
- 007-ticket-and-printing/002-print-ticket-with-retry
- 007-ticket-and-printing/003-reprint-ticket

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch with an override | "All within tolerance" shows NO |

## Out of Scope

- Ticket design changes.
