---
id: 002-reading-stability
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 014-device-integration
implemented: true
---

# Story: 002-reading-stability

## User Story

**As a** weighing operator
**I want** to know when the reading has settled
**So that** I confirm only a steady value

## Acceptance Criteria

- [ ] **Given** a settling reading, **When** it is displayed, **Then** "settling" is shown and confirmation stays unavailable
- [ ] **Given** the reading is stable and ACCEPTABLE, **When** it is evaluated, **Then** confirmation becomes available

## Requirements

- FR-16 Reading stability

## UI/UX Impact

Shows a "settling" indication until the reading is stable.

Mockup elements: E9 Status line (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: reading stable flag

## Test Expectations

- Unit tests; adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

If a real device has no stable flag, this story is dropped (A-5).

## Dependencies

### Requires
- 006-device-integration/001-live-weight-stream

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/007-status-messages-and-indicators

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Flag missing from a reading | Treated as not stable |

## Out of Scope

- Averaging or filtering.
