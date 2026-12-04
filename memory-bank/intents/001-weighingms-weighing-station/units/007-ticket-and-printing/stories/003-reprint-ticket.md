---
id: 003-reprint-ticket
unit: 007-ticket-and-printing
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 016-ticket-and-printing
implemented: true
---

# Story: 003-reprint-ticket

## User Story

**As a** weighing operator
**I want** to reprint a ticket, clearly marked
**So that** a lost ticket can be replaced without confusion

## Acceptance Criteria

- [ ] **Given** a printed ticket, **When** Reprint is requested, **Then** the new ticket carries "REPRINT"
- [ ] **Given** a reprint, **When** it completes, **Then** a REPRINT audit event is stored

## Requirements

- FR-37 Ticket reprint

## UI/UX Impact

A Reprint action; the reprinted ticket carries "REPRINT".

Mockup elements: E14 Done actions (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: POST /api/tickets

## Test Expectations

- Unit tests; adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Who may reprint is an open question (UQ-11).

## Dependencies

### Requires
- 007-ticket-and-printing/002-print-ticket-with-retry
- 002-operator-and-audit/004-audit-event-trail

### Enables
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Reprint of a PENDING write-back batch | Allowed; shows the PENDING status |

## Out of Scope

- Reprint history screen.
