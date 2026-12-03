---
id: 001-scale-and-rule-configuration
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 005-station-configuration
implemented: true
---

# Story: 001-scale-and-rule-configuration

## User Story

**As a** system administrator
**I want** scales, the scale threshold and the approaching percentage held as data
**So that** equipment changes need no code change

## Acceptance Criteria

- [ ] **Given** a fresh database, **When** the seed runs, **Then** the Precision Scale (3 kg, 0.1 g) and the Heavy-Duty Scale (32 kg, 1 g) exist
- [ ] **Given** the configuration is read, **When** the response is inspected, **Then** the threshold is 3 kg and the approaching percentage is 10%, all in milligrams
- [ ] **Given** the source code, **When** it is searched for scale capacities and the 3 kg threshold, **Then** none appear outside seed data

## Requirements

- FR-47 Configurable rules

## UI/UX Impact

None directly; values appear on the weighing screen.

## API Dependencies

- WeighingMS API: configuration read

## Test Expectations

- API tests; seed verification
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Types come from unit 001.

## Dependencies

### Requires
- 001-weighing-rules/002-select-scale-by-target

### Enables
- 003-station-configuration/002-configuration-updates-without-redeploy
- 003-station-configuration/003-default-tolerance-per-scale

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Missing configuration | The API reports unavailable rather than guessing |

## Out of Scope

- A configuration editing screen.
