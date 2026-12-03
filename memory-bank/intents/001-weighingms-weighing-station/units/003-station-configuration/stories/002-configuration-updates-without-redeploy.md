---
id: 002-configuration-updates-without-redeploy
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 005-station-configuration
implemented: true
---

# Story: 002-configuration-updates-without-redeploy

## User Story

**As a** system administrator
**I want** to change the threshold or a capacity without redeploying
**So that** the station adapts to new equipment

## Acceptance Criteria

- [ ] **Given** the threshold is changed from 3 kg to 4 kg, **When** a 3.500 kg target is evaluated next, **Then** the Precision Scale is selected, with no restart
- [ ] **Given** an invalid value (negative, or capacity below the threshold), **When** an update is attempted, **Then** it is rejected

## Requirements

- FR-47 Configurable rules
- NFR-11

## UI/UX Impact

None.

## API Dependencies

- WeighingMS API: configuration update

## Test Expectations

- API tests; unit tests for validation
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Changes are audited by the application log.

## Dependencies

### Requires
- 003-station-configuration/001-scale-and-rule-configuration

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Update while a weighing is in progress | Applies to the next evaluation only |

## Out of Scope

- Role-based configuration access beyond supervisor.
