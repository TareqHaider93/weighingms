---
id: 004-container-master-and-lookup
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 006-station-configuration
implemented: true
---

# Story: 004-container-master-and-lookup

## User Story

**As a** weighing operator
**I want** the container and its tare proposed and validated
**So that** the net weight excludes the container and the record shows which container was used

## Acceptance Criteria

- [ ] **Given** a seeded container id or tag, **When** it is looked up, **Then** its tare in milligrams is returned
- [ ] **Given** an unknown container, **When** it is looked up, **Then** it is rejected with a clear error
- [ ] **Given** a container marked out of service, **When** it is looked up, **Then** it is rejected

## Requirements

- FR-10 Container and tare

## UI/UX Impact

Supplies the "CONTAINER C-12, TARE 214 g" line in the weighing header, shown in kg.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: container lookup

## Test Expectations

- Unit tests; API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Seed: C-09, C-11, C-12 (214 g) and D-03, D-05 (1.850 kg).

## Dependencies

### Requires
- None

### Enables
- 009-weighing-session/004-confirm-lot-and-container

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Same container proposed for two components | Allowed; one container per component is the default (A-6) |

## Out of Scope

- Container maintenance screens.
