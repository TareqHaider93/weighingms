---
id: 010-block-overshoot-and-report-surplus
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 025-weighing-session
implemented: true
---

# Story: 010-block-overshoot-and-report-surplus

## User Story

**As a** weighing operator
**I want** a clear warning and the exact surplus when I pour too much
**So that** I know the quantity is excessive and by how much

## Acceptance Criteria

- [ ] **Given** Yellow RGB 94.0 g and a reading of 96.4 g, **When** the state is read, **Then** the surplus +2.4 g (+2.55%) is reported and confirmation is unavailable
- [ ] **Given** an overshoot, **When** it occurs, **Then** no other component's target changes
- [ ] **Given** the surplus values, **When** they are shown, **Then** they are computed from the live weight, not fixed text

## Requirements

- FR-28 Overshoot handling

## UI/UX Impact

The surplus panel shows the surplus amount and percent. It offers Re-tare, Quit and Supervisor override only.

Mockup elements: E10 Surplus panel (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: component state

## Test Expectations

- Vitest unit tests (domain)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Recovery policy beyond blocking (compensation or other) is decided at workbook Step 24 and extends this story then (D-13).

## Dependencies

### Requires
- 009-weighing-session/006-gate-confirmation
- 001-weighing-rules/005-hints-and-surplus

### Enables
- 011-weighingms-weighing-station-ui/009-overshoot-panel-and-override-form

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Weight returns into range after removal | Result returns to ACCEPTABLE |

## Out of Scope

- Proportional recalculation (open, UQ-1).
