---
id: 008-weighing-action-keys
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 029-weighingms-weighing-station-ui
implemented: true
---

# Story: 008-weighing-action-keys

## User Story

**As a** weighing operator
**I want** OK, Re-tare and Quit keys that behave correctly
**So that** I always know what I can do next

## Acceptance Criteria

- [ ] **Given** the result is not ACCEPTABLE or a precondition is missing, **When** the screen is shown, **Then** OK is disabled
- [ ] **Given** I press Re-tare, **When** it completes, **Then** the weight reads zero
- [ ] **Given** I press Quit, **When** I confirm, **Then** the component returns to pending
- [ ] **Given** the server refuses a confirmation, **When** OK was pressed, **Then** its reason is shown

## Requirements

- FR-18 Re-tare
- FR-24 Confirm gating
- FR-27 Quit a component

## UI/UX Impact

Action keys with function-key labels F1, F2, F4; OK disabled until the server would accept it.

Mockup elements: E11 Action keys (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: confirm, tare, quit

## Test Expectations

- Component tests; Playwright (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Labels match the mockup; hardware key handling is not specified.

## Dependencies

### Requires
- 009-weighing-session/006-gate-confirmation
- 009-weighing-session/009-quit-component
- 006-device-integration/003-tare-command

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Double press on OK | One record |

## Out of Scope

- Hardware key wiring.
