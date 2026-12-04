---
id: 002-print-ticket-with-retry
unit: 007-ticket-and-printing
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 016-ticket-and-printing
implemented: true
---

# Story: 002-print-ticket-with-retry

## User Story

**As a** weighing operator
**I want** to print the ticket and retry if the printer fails
**So that** a printer fault never blocks my batch

## Acceptance Criteria

- [ ] **Given** a built ticket, **When** Print is pressed, **Then** the dummy printer receives it and PRINTED is shown
- [ ] **Given** the printer is unavailable, **When** the batch completes, **Then** the batch is still WEIGHED and the failure is shown
- [ ] **Given** the printer returns, **When** Print is pressed again, **Then** it prints

## Requirements

- FR-35 Ticket generation
- FR-36 Printer unavailable

## UI/UX Impact

The Print ticket key, with success, failure and retry states.

Mockup elements: E14 Done actions (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: POST /api/tickets

## Test Expectations

- Adapter tests with fault injection
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Printer response is stored with the batch.

## Dependencies

### Requires
- 007-ticket-and-printing/001-build-weighing-ticket

### Enables
- 007-ticket-and-printing/003-reprint-ticket
- 009-weighing-session/011-complete-batch
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket
- 011-weighingms-weighing-station-ui/012-error-and-degraded-states

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Double press | One print job |

## Out of Scope

- Reprint (next story).
