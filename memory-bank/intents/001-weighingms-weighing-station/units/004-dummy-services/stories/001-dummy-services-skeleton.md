---
id: 001-dummy-services-skeleton
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 007-dummy-services
implemented: true
---

# Story: 001-dummy-services-skeleton

## User Story

**As a** developer
**I want** the dummy services to run as their own process on their own port
**So that** the integration boundary is real and demonstrable

## Acceptance Criteria

- [ ] **Given** Docker Compose is started, **When** the stack comes up, **Then** the dummy services run as a separate service on their own port
- [ ] **Given** the reset endpoint is called, **When** it completes, **Then** all dummy state returns to the seed
- [ ] **Given** the API code, **When** it is searched for imports of dummy code, **Then** only the adapter wiring imports it, and the dummy never imports API business logic

## Requirements

- DUM-6
- SC-1

## UI/UX Impact

None.

## API Dependencies

- Dummy: health and reset

## Test Expectations

- API tests for health and reset; a lint rule for the import boundary
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Lives in a `dummy-services` folder inside `src/api` with its own entry point (decision U-2).

## Dependencies

### Requires
- None

### Enables
- 004-dummy-services/002-dummy-orgatex-batches-and-recipes
- 004-dummy-services/004-dummy-scales
- 004-dummy-services/006-dummy-scanner-and-printer

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Dummy not running | Adapters report the integration as unavailable |

## Out of Scope

- Real integrations.
