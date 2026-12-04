---
id: 002-post-consumption-idempotently
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 012-orgatex-integration
implemented: true
---

# Story: 002-post-consumption-idempotently

## User Story

**As a** weighing operator
**I want** the actual consumption written back to OrgaTEX when the batch completes
**So that** production and stock reflect what I really weighed

## Acceptance Criteria

- [ ] **Given** a completed B-24187, **When** write-back runs, **Then** one consumption record with five components exists in the dummy
- [ ] **Given** the same completion is posted again, **When** it arrives, **Then** no second record is created
- [ ] **Given** write-back is in progress, **When** the UI asks for the status, **Then** CONFIRMED is reported only after the dummy returns success

## Requirements

- FR-33 OrgaTEX write-back and status

## UI/UX Impact

Provides the "Written to OrgaTEX: CONFIRMED hh:mm:ss" line.

Mockup elements: E12 Summary list (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: POST /api/batches/:batchId/consumption

## Test Expectations

- Unit tests for the idempotency key; adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Idempotency key derived from the session.

## Dependencies

### Requires
- 005-orgatex-integration/001-orgatex-adapter-reads

### Enables
- 005-orgatex-integration/004-pending-writeback-and-retry
- 009-weighing-session/011-complete-batch
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Success response lost | Retry with the same key creates no duplicate |

## Out of Scope

- Outage behaviour (next story).
