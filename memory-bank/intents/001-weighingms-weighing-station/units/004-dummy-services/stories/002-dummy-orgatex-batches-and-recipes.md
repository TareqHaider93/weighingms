---
id: 002-dummy-orgatex-batches-and-recipes
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 007-dummy-services
implemented: true
---

# Story: 002-dummy-orgatex-batches-and-recipes

## User Story

**As a** developer
**I want** a Dummy OrgaTEX that serves batches and recipes
**So that** the queue and recipe screens are fed by an API, not by embedded data

## Acceptance Criteria

- [ ] **Given** the dummy is running, **When** GET /api/batches is called, **Then** B-24187, B-24188, B-24190 and B-24191 are returned with order, machine, fabric, shade, component count and status
- [ ] **Given** the seed, **When** the statuses are inspected, **Then** at least two batches are RELEASED and at least one is QUEUED
- [ ] **Given** B-24187, **When** its recipe is requested, **Then** five components are returned with name, code, target and tolerance

## Requirements

- DUM-1

## UI/UX Impact

Feeds the batch table and recipe rail.

## API Dependencies

- Dummy: GET /api/batches
- Dummy: GET /api/batches/:batchId
- Dummy: GET /api/batches/:batchId/recipe

## Test Expectations

- API tests (the workbook's curl calls)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Quantities are served the way an external system might, as value plus unit (g or kg), so the adapter's translation is exercised.

## Dependencies

### Requires
- 004-dummy-services/001-dummy-services-skeleton

### Enables
- 004-dummy-services/003-dummy-orgatex-consumption-and-status
- 004-dummy-services/007-simulator-panel-and-fault-injection
- 005-orgatex-integration/001-orgatex-adapter-reads

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Unknown batch id | 404 |

## Out of Scope

- Recipe authoring.
