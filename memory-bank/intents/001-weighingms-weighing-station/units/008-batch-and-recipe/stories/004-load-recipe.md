---
id: 004-load-recipe
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 018-batch-and-recipe
implemented: true
---

# Story: 004-load-recipe

## User Story

**As a** weighing operator
**I want** the recipe loaded when I select a batch
**So that** I see exactly what to weigh

## Acceptance Criteria

- [ ] **Given** B-24187 is selected, **When** its recipe is requested, **Then** five components are returned with chemical id, name, target, unit and tolerance
- [ ] **Given** selection happened, **When** the recipe is shown, **Then** it appears within 3 seconds against the running dummy
- [ ] **Given** the recipe cannot be loaded, **When** selection happens, **Then** an error is shown and weighing cannot start

## Requirements

- FR-05 Recipe loading
- NFR-02

## UI/UX Impact

Fills the recipe rail.

Mockup elements: E4 Recipe rail head; E5 Component row (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: GET recipe

## Test Expectations

- API tests; a timing check of 3 seconds
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Recipes are read-only (BRD C-01).

## Dependencies

### Requires
- 008-batch-and-recipe/003-select-batch

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Recipe with zero components | Rejected as invalid |

## Out of Scope

- Recipe versions beyond what the batch pins.
