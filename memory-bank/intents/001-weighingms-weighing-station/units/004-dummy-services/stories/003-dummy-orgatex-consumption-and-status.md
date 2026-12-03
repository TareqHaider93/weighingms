---
id: 003-dummy-orgatex-consumption-and-status
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 007-dummy-services
implemented: true
---

# Story: 003-dummy-orgatex-consumption-and-status

## User Story

**As a** developer
**I want** a Dummy OrgaTEX that accepts consumption and status updates
**So that** the write-back can be demonstrated and verified

## Acceptance Criteria

- [ ] **Given** a consumption post for B-24187, **When** it is accepted, **Then** one record with five components is stored and can be read back
- [ ] **Given** the same idempotency key is posted twice, **When** the second arrives, **Then** no second record is created
- [ ] **Given** a status update to WEIGHING or WEIGHED, **When** it is posted, **Then** the batch status changes

## Requirements

- DUM-1

## UI/UX Impact

None.

## API Dependencies

- Dummy: POST /api/batches/:batchId/consumption
- Dummy: batch status update (proposed)
- Dummy: read stored consumption

## Test Expectations

- API tests including idempotency
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Status update and read-back are proposed contracts (UQ-9).

## Dependencies

### Requires
- 004-dummy-services/002-dummy-orgatex-batches-and-recipes

### Enables
- 004-dummy-services/007-simulator-panel-and-fault-injection

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Post for an unknown batch | 404 |

## Out of Scope

- Authentication.
