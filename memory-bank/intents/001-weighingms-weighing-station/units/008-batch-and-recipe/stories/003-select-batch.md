---
id: 003-select-batch
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 018-batch-and-recipe
implemented: true
---

# Story: 003-select-batch

## User Story

**As a** weighing operator
**I want** to select a batch by touch or by scanning its card
**So that** I can start quickly

## Acceptance Criteria

- [ ] **Given** a batch row is touched or its card is scanned, **When** selection happens, **Then** the same batch is selected
- [ ] **Given** an unknown batch code is scanned, **When** selection is attempted, **Then** an error is shown and nothing changes
- [ ] **Given** a scanned batch that is not eligible, **When** selection is attempted, **Then** the reason is shown

## Requirements

- FR-03 Select a batch

## UI/UX Impact

Row touch and the scan prompt both select the batch.

Mockup elements: E2 Scan prompt; E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: select batch

## Test Expectations

- API tests; unit tests for code lookup
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Scan events come from unit 006.

## Dependencies

### Requires
- 008-batch-and-recipe/002-batch-eligibility-rule
- 006-device-integration/006-scanner-events

### Enables
- 008-batch-and-recipe/004-load-recipe
- 009-weighing-session/001-start-weighing-session
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Scan of a card for another batch while one is open | Refused until the current batch is left |

## Out of Scope

- Session creation (unit 009).
