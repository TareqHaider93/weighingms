---
id: 003-batch-queue-screen
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 021-weighingms-weighing-station-ui
implemented: true
---

# Story: 003-batch-queue-screen

## User Story

**As a** weighing operator
**I want** to see the queue and pick or scan a batch
**So that** I can begin weighing

## Acceptance Criteria

- [ ] **Given** the four seed batches, **When** the screen opens, **Then** all four are listed with their fields from the API
- [ ] **Given** a QUEUED row, **When** it is touched, **Then** it shows "Not released" and does nothing
- [ ] **Given** a RELEASED row or its scanned card, **When** it is chosen, **Then** its recipe loads and the weighing screen opens
- [ ] **Given** a WEIGHING row, **When** it is chosen, **Then** the batch opens at the component in progress

## Requirements

- FR-01 Batch queue
- FR-02 Batch eligibility
- FR-03 Select a batch
- FR-44 Resume an interrupted batch

## UI/UX Impact

Scan prompt and batch table; non-ready rows disabled with a reason; WEIGHED rows open the review; WEIGHING rows resume.

Mockup elements: E2 Scan prompt; E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: batches, select, start

## Test Expectations

- Component tests; Playwright (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

No `const batches = [...]` anywhere in the UI (workbook Step 19).

## Dependencies

### Requires
- 008-batch-and-recipe/001-batch-queue-listing
- 008-batch-and-recipe/002-batch-eligibility-rule
- 008-batch-and-recipe/003-select-batch
- 009-weighing-session/001-start-weighing-session

### Enables
- 011-weighingms-weighing-station-ui/011-review-completed-batch
- 011-weighingms-weighing-station-ui/014-accessibility-touch-and-strings

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| API unavailable | Error state, no stale rows |

## Out of Scope

- Filtering and search.
