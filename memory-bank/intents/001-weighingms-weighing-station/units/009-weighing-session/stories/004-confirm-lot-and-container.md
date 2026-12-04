---
id: 004-confirm-lot-and-container
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 022-weighing-session
implemented: true
---

# Story: 004-confirm-lot-and-container

## User Story

**As a** weighing operator
**I want** to confirm the proposed lot and container for the chemical
**So that** the record shows what was really used

## Acceptance Criteria

- [ ] **Given** the proposed lot for Yellow RGB, **When** it is shown, **Then** the lot (e.g. 2026-0387) is displayed for confirmation
- [ ] **Given** the lot is unconfirmed, **When** confirmation is attempted, **Then** it is refused
- [ ] **Given** a container tag is scanned, **When** it is accepted, **Then** it replaces the proposed container and its tare applies
- [ ] **Given** an unknown container is scanned, **When** it is checked, **Then** it is rejected

## Requirements

- FR-09 Dyestuff lot
- FR-10 Container and tare

## UI/UX Impact

Lot and container confirmation in the weighing header.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: confirm lot, confirm container
- Container lookup

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Lot and container proposed, operator confirms (D-10).

## Dependencies

### Requires
- 009-weighing-session/002-select-chemical
- 003-station-configuration/004-container-master-and-lookup

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/005-weighing-header-and-preconditions

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| No lot available for the dyestuff | Confirmation is blocked with a clear message |

## Out of Scope

- Lot or container creation.
