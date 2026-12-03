---
id: 001-orgatex-adapter-reads
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 011-orgatex-integration
implemented: true
---

# Story: 001-orgatex-adapter-reads

## User Story

**As a** developer
**I want** one adapter that reads batches and recipes and translates them to internal types
**So that** no other code knows how OrgaTEX is reached

## Acceptance Criteria

- [ ] **Given** a dummy recipe in g and kg, **When** it is read through the adapter, **Then** all quantities are integer milligrams
- [ ] **Given** malformed or incomplete external data, **When** it is read, **Then** it is rejected with an error and no partial data is passed on
- [ ] **Given** the dummy is unreachable, **When** a read is attempted, **Then** a typed unavailable error is raised

## Requirements

- NFR-12
- FR-01 Batch queue
- FR-05 Recipe loading

## UI/UX Impact

None.

## API Dependencies

- Dummy: batches, batch detail, recipe

## Test Expectations

- Unit tests for translation; adapter tests against the running dummy
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Interface in business terms (`getReleasedBatches`, `getRecipe`), not dummy wire formats.

## Dependencies

### Requires
- 004-dummy-services/002-dummy-orgatex-batches-and-recipes

### Enables
- 005-orgatex-integration/002-post-consumption-idempotently
- 005-orgatex-integration/003-update-batch-status
- 008-batch-and-recipe/001-batch-queue-listing

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Unknown unit in the data | Rejected |

## Out of Scope

- Eligibility (unit 008).
