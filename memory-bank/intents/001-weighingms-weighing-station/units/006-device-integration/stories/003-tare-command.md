---
id: 003-tare-command
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 013-device-integration
implemented: true
---

# Story: 003-tare-command

## User Story

**As a** weighing operator
**I want** to re-tare the selected scale
**So that** the net reading restarts from zero

## Acceptance Criteria

- [ ] **Given** a non-zero reading, **When** Re-tare is pressed, **Then** the next reading is zero and the result returns to UNDER
- [ ] **Given** the scale is unavailable, **When** Re-tare is pressed, **Then** an error is shown and nothing changes

## Requirements

- FR-18 Re-tare

## UI/UX Impact

The Re-tare key (F2).

Mockup elements: E11 Action keys (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: POST /api/scales/:scaleId/tare

## Test Expectations

- Adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Does not change the container's recorded tare.

## Dependencies

### Requires
- 006-device-integration/001-live-weight-stream

### Enables
- 011-weighingms-weighing-station-ui/008-weighing-action-keys

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Re-tare during a settling reading | Applies after the reading settles |

## Out of Scope

- Container tare management (unit 003).
