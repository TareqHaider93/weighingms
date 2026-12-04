---
id: 012-error-and-degraded-states
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 031-weighingms-weighing-station-ui
implemented: true
---

# Story: 012-error-and-degraded-states

## User Story

**As a** weighing operator
**I want** clear screens when something is down
**So that** I know what is wrong and what I can still do

## Acceptance Criteria

- [ ] **Given** the scale is disconnected, **When** the weighing screen is shown, **Then** "Scale unavailable" appears and OK is disabled
- [ ] **Given** OrgaTEX is down at completion, **When** the completion screen is shown, **Then** the batch is WEIGHED with PENDING and a Retry
- [ ] **Given** the printer is down, **When** Print is pressed, **Then** a failure message and a Retry appear and the batch stays WEIGHED
- [ ] **Given** a scale is past calibration, **When** a component on it is active, **Then** a clear message blocks confirmation

## Requirements

- FR-13 Scale calibration status
- FR-34 OrgaTEX unavailable
- FR-36 Printer unavailable
- FR-38 Scale unavailable
- FR-39 Scanner events

## UI/UX Impact

Banners and states for scale unavailable, calibration blocked, OrgaTEX unavailable or PENDING, printer down, scanner down, recipe load failure.

Mockup elements: E7 Readout (3 cells); E15 Status strip (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: device status, errors

## Test Expectations

- Component tests; Playwright (when approved) with fault injection
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Workbook Step 30 failure scenarios.

## Dependencies

### Requires
- 006-device-integration/004-scale-unavailable-detection
- 006-device-integration/005-scale-calibration-status
- 005-orgatex-integration/004-pending-writeback-and-retry
- 007-ticket-and-printing/002-print-ticket-with-retry

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Several failures at once | All are shown, none hides another |

## Out of Scope

- Alert sounds.
