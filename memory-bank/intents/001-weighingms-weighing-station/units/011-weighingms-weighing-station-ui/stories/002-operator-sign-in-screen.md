---
id: 002-operator-sign-in-screen
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 019-weighingms-weighing-station-ui
implemented: true
---

# Story: 002-operator-sign-in-screen

## User Story

**As a** weighing operator
**I want** a sign-in screen for my badge and PIN
**So that** I can start work

## Acceptance Criteria

- [x] **Given** the scanner delivers my badge, **When** the PIN keypad is shown, **Then** I can enter my PIN with large touch keys
- [x] **Given** a wrong PIN, **When** I submit, **Then** an error is shown and I stay signed out
- [x] **Given** I am signed out, **When** I open any weighing screen, **Then** I am sent to sign-in

## Requirements

- FR-41 Operator identification

## UI/UX Impact

A badge scan prompt and a large PIN keypad in the mockup's style.

Mockup elements: E1 Top bar (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: sign-in

## Test Expectations

- Component tests; Playwright (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

New screen; none in the mockup (UI analysis section 14).

## Dependencies

### Requires
- 002-operator-and-audit/001-operator-sign-in

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Scanner unavailable | Badge id can be keyed in |

## Out of Scope

- SSO.
