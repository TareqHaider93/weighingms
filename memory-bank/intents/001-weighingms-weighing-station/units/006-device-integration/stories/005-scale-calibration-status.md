---
id: 005-scale-calibration-status
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 014-device-integration
implemented: true
---

# Story: 005-scale-calibration-status

## User Story

**As a** supervisor
**I want** a scale past its calibration date to be blocked
**So that** no weighing is accepted on an unreliable scale

## Acceptance Criteria

- [ ] **Given** a scale past its calibration due date, **When** its status is read, **Then** it is reported out of calibration
- [ ] **Given** a component on that scale, **When** confirmation is attempted, **Then** it is blocked with a clear message and a CALIBRATION_BLOCK audit event
- [ ] **Given** the other scale, **When** it is used, **Then** it still works

## Requirements

- FR-13 Scale calibration status

## UI/UX Impact

The status strip shows the scale as out of calibration, and confirmation shows a clear message.

Mockup elements: E15 Status strip (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: scale status (calibration due)

## Test Expectations

- Adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Audit through unit 002.

## Dependencies

### Requires
- 006-device-integration/001-live-weight-stream

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/012-error-and-degraded-states

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Due date today | Treated as in calibration until the day ends |

## Out of Scope

- Recording calibration events.
