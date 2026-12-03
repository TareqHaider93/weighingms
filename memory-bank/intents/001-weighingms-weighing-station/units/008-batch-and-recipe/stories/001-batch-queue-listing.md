---
id: 001-batch-queue-listing
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 017-batch-and-recipe
implemented: true
---

# Story: 001-batch-queue-listing

## User Story

**As a** weighing operator
**I want** to see the batches that need weighing
**So that** I know what work exists

## Acceptance Criteria

- [x] **Given** the dummy has four batches, **When** the queue is requested, **Then** all four are returned with every listed field
- [x] **Given** OrgaTEX is unreachable, **When** the queue is requested, **Then** an error is returned and no stale list is shown
- [x] **Given** a batch changes status, **When** the queue is requested again, **Then** the new status is shown

## Requirements

- FR-01 Batch queue

## UI/UX Impact

The batch table: batch, order, machine, fabric/lot, shade, components, status.

Mockup elements: E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: GET batches

## Test Expectations

- API tests against the dummy
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Goes through the OrgaTEX adapter only (no embedded data).

## Dependencies

### Requires
- 005-orgatex-integration/001-orgatex-adapter-reads

### Enables
- 008-batch-and-recipe/002-batch-eligibility-rule
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Empty queue | Empty list, not an error |

## Out of Scope

- Eligibility (next story).
