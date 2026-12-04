---
id: 003-update-batch-status
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 012-orgatex-integration
implemented: true
---

# Story: 003-update-batch-status

## User Story

**As a** weighing operator
**I want** OrgaTEX to know when a batch is being weighed and when it is done
**So that** the production system shows the true state

## Acceptance Criteria

- [ ] **Given** weighing starts on a RELEASED batch, **When** the session opens, **Then** the batch status becomes WEIGHING
- [ ] **Given** the batch completes, **When** write-back succeeds, **Then** the batch status becomes WEIGHED
- [ ] **Given** the status update fails, **When** it is attempted, **Then** the local state is unchanged and the update is retried

## Requirements

- FR-33 OrgaTEX write-back and status

## UI/UX Impact

The queue's status tags reflect the updated statuses.

Mockup elements: E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: batch status update (proposed)

## Test Expectations

- Adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Contract proposed (UQ-9).

## Dependencies

### Requires
- 005-orgatex-integration/001-orgatex-adapter-reads

### Enables
- 009-weighing-session/001-start-weighing-session
- 009-weighing-session/011-complete-batch

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Status already WEIGHING after a resume | No error |

## Out of Scope

- Status changes by other systems.
