---
id: 007-status-messages-and-indicators
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 028-weighingms-weighing-station-ui
implemented: true
---

# Story: 007-status-messages-and-indicators

## User Story

**As a** weighing operator
**I want** a clear message and colour for under, acceptable and over
**So that** I understand the situation at a glance

## Acceptance Criteria

- [ ] **Given** the result is UNDER, **When** it is shown, **Then** the line says more chemical is required and how much remains
- [ ] **Given** the result is ACCEPTABLE, **When** it is shown, **Then** the line says the requirement is satisfied and to confirm
- [ ] **Given** the result is OVER, **When** it is shown, **Then** the line warns the quantity is excessive with the surplus
- [ ] **Given** all three states, **When** they are viewed in greyscale, **Then** they can still be told apart by text or icon

## Requirements

- FR-16 Reading stability
- FR-21 Visual hints
- FR-22 Status messages
- FR-23 Visual indicators

## UI/UX Impact

Status line and number/bar colours; amber "approaching"; "target achieved"; "settling".

Mockup elements: E9 Status line (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: component state

## Test Expectations

- Component tests; a greyscale check
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Colour is never the only cue (FR-23).

## Dependencies

### Requires
- 001-weighing-rules/004-classify-weight
- 001-weighing-rules/005-hints-and-surplus
- 006-device-integration/002-reading-stability

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Settling reading | Shown regardless of result |

## Out of Scope

- Audio alerts.
