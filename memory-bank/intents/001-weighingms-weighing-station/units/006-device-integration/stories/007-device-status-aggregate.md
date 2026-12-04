---
id: 007-device-status-aggregate
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 015-device-integration
implemented: true
---

# Story: 007-device-status-aggregate

## User Story

**As a** weighing operator
**I want** to see at a glance whether the devices and OrgaTEX are working
**So that** I know why something is blocked

## Acceptance Criteria

- [ ] **Given** any dummy is made unavailable, **When** 5 seconds pass, **Then** its indicator changes on the status strip
- [ ] **Given** all devices work, **When** the strip is read, **Then** all five show ready and the OrgaTEX link time is shown

## Requirements

- FR-40 Device status

## UI/UX Impact

The status strip: both scales, scanner, printer, OrgaTEX link time.

Mockup elements: E15 Status strip (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: status of each dummy

## Test Expectations

- Adapter tests with fault injection
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Aggregates device and OrgaTEX state.

## Dependencies

### Requires
- 004-dummy-services/007-simulator-panel-and-fault-injection

### Enables
- 011-weighingms-weighing-station-ui/001-app-shell-and-status-strip

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Status endpoint slow | Shown as unknown rather than ready |

## Out of Scope

- Historical device logs.
