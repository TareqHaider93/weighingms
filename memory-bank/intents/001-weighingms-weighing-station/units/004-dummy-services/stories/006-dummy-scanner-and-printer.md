---
id: 006-dummy-scanner-and-printer
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 009-dummy-services
implemented: true
---

# Story: 006-dummy-scanner-and-printer

## User Story

**As a** developer
**I want** a dummy scanner and a dummy printer
**So that** scanning and printing can be built and demonstrated

## Acceptance Criteria

- [ ] **Given** a scan is triggered for a batch card, dyestuff barcode, operator badge or container tag, **When** it is delivered, **Then** an event with the type and code is available
- [ ] **Given** an unknown code, **When** it is triggered, **Then** an event is delivered and handled as unknown by the consumer
- [ ] **Given** a ticket is posted, **When** it is accepted, **Then** a rendered ticket and a PRINTED status are returned

## Requirements

- DUM-3
- DUM-4

## UI/UX Impact

None.

## API Dependencies

- Dummy: scanner events (proposed)
- Dummy: POST /api/tickets

## Test Expectations

- API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Scanner contract is proposed (UQ-9).

## Dependencies

### Requires
- 004-dummy-services/001-dummy-services-skeleton

### Enables
- 004-dummy-services/007-simulator-panel-and-fault-injection
- 006-device-integration/006-scanner-events

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Ticket posted with missing fields | 400 |

## Out of Scope

- Real label languages.
