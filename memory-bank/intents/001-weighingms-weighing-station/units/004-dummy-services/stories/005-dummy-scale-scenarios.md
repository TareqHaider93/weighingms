---
id: 005-dummy-scale-scenarios
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 008-dummy-services
implemented: true
---

# Story: 005-dummy-scale-scenarios

## User Story

**As a** demo presenter
**I want** to make the dummy scale rise toward the target, stall, enter the range or overshoot
**So that** every weighing situation can be demonstrated and tested

## Acceptance Criteria

- [ ] **Given** a target is set, **When** dispense is started, **Then** the weight rises quickly, then eases as it nears the target, at 10 readings per second or better
- [ ] **Given** a stall scenario, **When** it runs, **Then** the weight stays below the acceptable range
- [ ] **Given** an overshoot scenario, **When** it runs, **Then** the weight enters the range and then exceeds it
- [ ] **Given** reset is requested, **When** it completes, **Then** the weight is zero

## Requirements

- DUM-2

## UI/UX Impact

Drives the live weight shown on the weighing screen.

## API Dependencies

- Dummy: simulator API (proposed)

## Test Expectations

- API tests for each scenario
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Behaviour taken from the mockup's simulator (UI analysis section 10, rule 12).

## Dependencies

### Requires
- 004-dummy-services/004-dummy-scales

### Enables
- 004-dummy-services/007-simulator-panel-and-fault-injection

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Scenario started on a disconnected scale | Refused |

## Out of Scope

- Operator-facing demo controls.
