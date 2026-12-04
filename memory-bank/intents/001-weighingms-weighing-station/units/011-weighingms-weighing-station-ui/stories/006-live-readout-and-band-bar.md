---
id: 006-live-readout-and-band-bar
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 028-weighingms-weighing-station-ui
implemented: true
---

# Story: 006-live-readout-and-band-bar

## User Story

**As a** weighing operator
**I want** a large live weight with target, remaining and a bar showing the acceptable band
**So that** I can pour and watch without calculating

## Acceptance Criteria

- [ ] **Given** Yellow RGB, **When** the screen is shown, **Then** target 0.0940 kg and range 0.0935 to 0.0945 kg are displayed
- [ ] **Given** the target is exceeded, **When** it is shown, **Then** still-to-weigh reads 0
- [ ] **Given** the bar, **When** it is shown, **Then** the band and the target are both marked and visible

## Requirements

- FR-15 Live weight
- FR-17 Weighing display

## UI/UX Impact

Three readout cells (weighed now, still to weigh, target) and the progress bar with band, target marker and caption.

Mockup elements: E7 Readout (3 cells); E8 Progress bar (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: live weight, component state

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Bar full-scale value needs a rule (UI analysis section 12, question 9). Weight is net.

## Dependencies

### Requires
- 006-device-integration/001-live-weight-stream
- 001-weighing-rules/003-tolerance-and-acceptable-range

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Band narrower than a few pixels | Drawn at a minimum visible width |

## Out of Scope

- Gross weight display.
