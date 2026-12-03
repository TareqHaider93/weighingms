---
id: 002-batch-eligibility-rule
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 017-batch-and-recipe
implemented: true
---

# Story: 002-batch-eligibility-rule

## User Story

**As a** weighing operator
**I want** only batches that are ready to be selectable
**So that** I cannot weigh a batch the production system has not released

## Acceptance Criteria

- [x] **Given** a QUEUED batch, **When** it is listed, **Then** it is not selectable and shows "Not released"
- [x] **Given** a start request for a QUEUED batch, **When** the server receives it, **Then** it is refused with 409
- [x] **Given** RELEASED and WEIGHING batches, **When** they are listed, **Then** they are selectable

## Requirements

- FR-02 Batch eligibility

## UI/UX Impact

Rows that are not selectable show a reason such as "Not released".

Mockup elements: E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: GET batches, start session

## Test Expectations

- Vitest unit tests; API tests for 409
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

WEIGHED opens read-only review (unit 009).

## Dependencies

### Requires
- 008-batch-and-recipe/001-batch-queue-listing

### Enables
- 008-batch-and-recipe/003-select-batch
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| CANCELLED batch | Not selectable, reason shown |

## Out of Scope

- Changing statuses.
