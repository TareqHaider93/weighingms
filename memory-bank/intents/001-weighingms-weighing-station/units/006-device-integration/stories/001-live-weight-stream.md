---
id: 001-live-weight-stream
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 013-device-integration
implemented: true
---

# Story: 001-live-weight-stream

## User Story

**As a** weighing operator
**I want** the live weight of the selected scale
**So that** I can see the quantity change as I pour

## Acceptance Criteria

- [ ] **Given** the dummy scale's value changes, **When** the app is open on the weighing screen, **Then** the displayed weight follows it
- [ ] **Given** a reading is taken, **When** it is displayed, **Then** it lags the reading by at most 200 ms
- [ ] **Given** two scales exist, **When** one is selected, **Then** only the selected scale's readings are used

## Requirements

- FR-15 Live weight
- NFR-01

## UI/UX Impact

Feeds the large "Weighed now" figure.

Mockup elements: E7 Readout (3 cells) (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: GET /api/scales/:scaleId/weight

## Test Expectations

- Adapter tests; a timing check of the 200 ms lag
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Transport (polling, server-sent events, WebSocket) is chosen in the design stage.

## Dependencies

### Requires
- 004-dummy-services/004-dummy-scales

### Enables
- 006-device-integration/002-reading-stability
- 006-device-integration/003-tare-command
- 006-device-integration/004-scale-unavailable-detection
- 006-device-integration/005-scale-calibration-status
- 011-weighingms-weighing-station-ui/006-live-readout-and-band-bar

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Out-of-order readings | Latest by time wins |

## Out of Scope

- Classification (unit 001).
