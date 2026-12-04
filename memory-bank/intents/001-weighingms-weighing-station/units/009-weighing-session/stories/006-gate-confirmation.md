---
id: 006-gate-confirmation
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 022-weighing-session
implemented: true
---

# Story: 006-gate-confirmation

## User Story

**As a** weighing operator
**I want** confirmation to be possible only when the weighing is truly valid
**So that** an unsuccessful weighing is never recorded as successful

## Acceptance Criteria

- [ ] **Given** result UNDER or OVER, **When** confirmation is attempted, **Then** it is refused (server returns WEIGHT_OUT_OF_TOLERANCE)
- [ ] **Given** a direct API confirmation of 94.6 g for Yellow RGB, **When** it is received, **Then** it is refused
- [ ] **Given** identity, lot, container, stability, scale connection and calibration are not all satisfied, **When** confirmation is attempted, **Then** it is refused naming the missing condition
- [ ] **Given** all conditions are satisfied, **When** confirmation is attempted, **Then** it is accepted

## Requirements

- FR-24 Confirm gating

## UI/UX Impact

OK is enabled only when the server would accept it.

Mockup elements: E11 Action keys (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: confirm

## Test Expectations

- Vitest unit tests (domain), every precondition; API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

The UI mirrors but never replaces this check.

## Dependencies

### Requires
- 009-weighing-session/003-verify-dyestuff-identity
- 009-weighing-session/004-confirm-lot-and-container
- 009-weighing-session/005-enforce-automatic-scale
- 001-weighing-rules/004-classify-weight
- 006-device-integration/002-reading-stability
- 006-device-integration/004-scale-unavailable-detection
- 006-device-integration/005-scale-calibration-status

### Enables
- 009-weighing-session/007-record-confirmed-weighing
- 009-weighing-session/008-supervisor-override
- 009-weighing-session/010-block-overshoot-and-report-surplus
- 011-weighingms-weighing-station-ui/008-weighing-action-keys

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Weight changes between the check and the save | The submitted reading is the one evaluated |

## Out of Scope

- The override path (own story).
