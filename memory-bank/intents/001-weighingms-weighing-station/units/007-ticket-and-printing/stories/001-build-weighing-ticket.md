---
id: 001-build-weighing-ticket
unit: 007-ticket-and-printing
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 016-ticket-and-printing
implemented: true
---

# Story: 001-build-weighing-ticket

## User Story

**As a** weighing operator
**I want** a weighing ticket generated for the finished batch
**So that** the container carries a record to the machine

## Acceptance Criteria

- [ ] **Given** a completed B-24187, **When** the ticket is built, **Then** it lists batch, order, machine, shade, date, operator and five components with target and actual
- [ ] **Given** a batch with an override, **When** the ticket is built, **Then** the status line is not "ALL WITHIN TOLERANCE" and shows the override
- [ ] **Given** the ticket, **When** it is built, **Then** it carries a barcode of the batch id

## Requirements

- FR-35 Ticket generation

## UI/UX Impact

The ticket panel on the completion screen: header, batch fields, component rows, status line, barcode.

Mockup elements: E13 Ticket (see `ui-analysis.md` section 2).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Label content is invented for training (UQ-5). Takes a plain summary object.

## Dependencies

### Requires
- None

### Enables
- 007-ticket-and-printing/002-print-ticket-with-retry
- 009-weighing-session/011-complete-batch
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Component with a very long name | Truncated with the full name kept in the data |

## Out of Scope

- Printing (next story).
