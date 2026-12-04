---
id: 005-weighing-header-and-preconditions
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 029-weighingms-weighing-station-ui
implemented: true
---

# Story: 005-weighing-header-and-preconditions

## User Story

**As a** weighing operator
**I want** to see which chemical, scale, lot and container I am using, and to complete the checks
**So that** I start weighing only when everything is correct

## Acceptance Criteria

- [ ] **Given** Yellow RGB is active, **When** the header is shown, **Then** the Precision Scale badge shows "automatic" with no way to change it
- [ ] **Given** identity, lot or container are unconfirmed, **When** the screen is shown, **Then** each shows what is missing
- [ ] **Given** a wrong dyestuff is scanned, **When** it is checked, **Then** a clear mismatch message is shown

## Requirements

- FR-08 Dyestuff identity verification
- FR-09 Dyestuff lot
- FR-10 Container and tare
- FR-11 Automatic scale selection
- FR-14 No manual scale choice

## UI/UX Impact

Chemical name; meta line (code, lot, container, tare); "Scale selected / <scale> / automatic" badge; identity, lot and container confirmation.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: component, verify identity, confirm lot and container

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Confirmation steps are a new design in the mockup's style.

## Dependencies

### Requires
- 009-weighing-session/003-verify-dyestuff-identity
- 009-weighing-session/004-confirm-lot-and-container
- 009-weighing-session/005-enforce-automatic-scale

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Container tag scanned for another container | Replaces the proposal |

## Out of Scope

- Manual scale selection.
