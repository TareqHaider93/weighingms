---
id: 004-dummy-scales
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 008-dummy-services
implemented: true
---

# Story: 004-dummy-scales

## User Story

**As a** developer
**I want** two dummy scales with realistic readings
**So that** live weight and tare can be built and tested

## Acceptance Criteria

- [ ] **Given** the dummy is running, **When** GET /api/scales is called, **Then** a Precision Scale (3 kg) and a Heavy-Duty Scale (32 kg) are listed
- [ ] **Given** a scale, **When** its weight is read, **Then** the reading carries a stable flag and respects the scale's resolution
- [ ] **Given** a scale with material on it, **When** tare is posted, **Then** the next net reading is zero
- [ ] **Given** a scale, **When** its status is read, **Then** connected state and calibration due date are returned

## Requirements

- DUM-2

## UI/UX Impact

None.

## API Dependencies

- Dummy: GET /api/scales
- Dummy: GET /api/scales/:scaleId/status
- Dummy: GET /api/scales/:scaleId/weight
- Dummy: POST /api/scales/:scaleId/tare

## Test Expectations

- API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Training contract, not a claim about real indicators.

## Dependencies

### Requires
- 004-dummy-services/001-dummy-services-skeleton

### Enables
- 004-dummy-services/005-dummy-scale-scenarios
- 004-dummy-services/007-simulator-panel-and-fault-injection
- 006-device-integration/001-live-weight-stream

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Reading while a scenario is moving | Stable flag is false until it settles |

## Out of Scope

- Real serial protocols.
