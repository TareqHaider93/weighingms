---
id: 004-scale-unavailable-detection
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 014-device-integration
implemented: true
---

# Story: 004-scale-unavailable-detection

## User Story

**As a** weighing operator
**I want** to be told at once if the scale is disconnected
**So that** I never trust a stale number

## Acceptance Criteria

- [ ] **Given** the selected scale is disconnected, **When** 2 seconds pass, **Then** "Scale unavailable" replaces the live value and confirmation is unavailable
- [ ] **Given** the scale reconnects, **When** readings resume, **Then** the live value returns
- [ ] **Given** a confirmation is sent during the outage, **When** the server receives it, **Then** it is refused

## Requirements

- FR-38 Scale unavailable

## UI/UX Impact

Replaces the live figure with "Scale unavailable" and updates the status strip.

Mockup elements: E7 Readout (3 cells); E15 Status strip (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: scale status / fault injection

## Test Expectations

- Adapter tests with fault injection
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Fail-safe rule from the error-handling standard.

## Dependencies

### Requires
- 006-device-integration/001-live-weight-stream

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/012-error-and-degraded-states

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Intermittent connection | Flaps are shown as unavailable until stable readings return |

## Out of Scope

- Alerting outside the UI.
