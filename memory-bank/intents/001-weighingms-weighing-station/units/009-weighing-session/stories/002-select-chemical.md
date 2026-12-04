---
id: 002-select-chemical
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 020-weighing-session
implemented: true
---

# Story: 002-select-chemical

## User Story

**As a** weighing operator
**I want** to choose any pending chemical, with the next one suggested
**So that** I can work in the order that suits the floor

## Acceptance Criteria

- [x] **Given** pending components, **When** I select any of them, **Then** exactly one is ACTIVE
- [x] **Given** a WEIGHED component, **When** I select it, **Then** nothing changes
- [x] **Given** I switch components, **When** selection happens, **Then** the live measurement state resets for the new one
- [x] **Given** components remain, **When** the screen is shown, **Then** the next one in recipe order is marked as suggested

## Requirements

- FR-07 Select a chemical

## UI/UX Impact

Row selection; the suggested next row is marked.

Mockup elements: E5 Component row (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: select component

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Free order (D-5).

## Dependencies

### Requires
- 009-weighing-session/001-start-weighing-session

### Enables
- 009-weighing-session/003-verify-dyestuff-identity
- 009-weighing-session/004-confirm-lot-and-container
- 009-weighing-session/005-enforce-automatic-scale
- 009-weighing-session/009-quit-component
- 011-weighingms-weighing-station-ui/004-recipe-rail

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Selecting while a reading is running | The previous attempt is abandoned without a record |

## Out of Scope

- Enforced order (rejected in D-5).
