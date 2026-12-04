---
id: 007-simulator-panel-and-fault-injection
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 010-dummy-services
implemented: true
---

# Story: 007-simulator-panel-and-fault-injection

## User Story

**As a** demo presenter
**I want** a control page and API to run scenarios and inject faults
**So that** I can demonstrate success and every failure without touching the operator UI

## Acceptance Criteria

- [ ] **Given** the panel is open, **When** I press dispense, overshoot or reset, **Then** the dummy scale follows the chosen scenario
- [ ] **Given** a fault is injected, **When** it is applied to the scale, OrgaTEX, scanner or printer, **Then** that dummy becomes unavailable until cleared
- [ ] **Given** calibration due is set on the Precision Scale, **When** its status is read, **Then** it reports out of calibration
- [ ] **Given** the same actions, **When** they are called as API requests, **Then** they work without the panel

## Requirements

- DUM-5
- SC-2

## UI/UX Impact

None in the operator UI (SC-2).

## API Dependencies

- Dummy: simulator panel
- Dummy: fault injection API

## Test Expectations

- API tests; Playwright smoke of the panel (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Separate URL, not part of the operator terminal (SC-2).

## Dependencies

### Requires
- 004-dummy-services/002-dummy-orgatex-batches-and-recipes
- 004-dummy-services/003-dummy-orgatex-consumption-and-status
- 004-dummy-services/004-dummy-scales
- 004-dummy-services/005-dummy-scale-scenarios
- 004-dummy-services/006-dummy-scanner-and-printer

### Enables
- 006-device-integration/007-device-status-aggregate

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Several faults at once | Each is independent |

## Out of Scope

- Operator-facing controls.
