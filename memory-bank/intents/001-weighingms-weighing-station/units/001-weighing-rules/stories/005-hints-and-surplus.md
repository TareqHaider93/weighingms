---
id: 005-hints-and-surplus
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 002-weighing-rules
implemented: true
---

# Story: 005-hints-and-surplus

## User Story

**As a** weighing operator
**I want** a "Target achieved" hint, an "Approaching" hint and the exact surplus when over
**So that** I can pour carefully near the target and know by how much I overshot

## Acceptance Criteria

- [ ] **Given** a weight within one scale resolution step of the target, **When** it is evaluated, **Then** "Target achieved" is flagged
- [ ] **Given** a weight at 91% of the target and still UNDER, **When** it is evaluated, **Then** "Approaching" is flagged
- [ ] **Given** a target of 94.0 g and a reading of 96.4 g, **When** surplus is computed, **Then** it is +2.4 g and 2.55% of target
- [ ] **Given** any reading, **When** hints are computed, **Then** the three-state result is unchanged

## Requirements

- FR-21 Visual hints
- FR-28 Overshoot handling

## UI/UX Impact

Supplies the amber "approaching" hint, the "target achieved" hint and the surplus values shown on the surplus panel.

Mockup elements: E9 Status line; E10 Surplus panel (see `ui-analysis.md` section 2).

## API Dependencies

- None

## Test Expectations

- Vitest unit tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

The approaching percentage is configuration (default 10%, from the mockup's 90% threshold).

## Dependencies

### Requires
- 001-weighing-rules/004-classify-weight

### Enables
- 009-weighing-session/010-block-overshoot-and-report-surplus
- 011-weighingms-weighing-station-ui/007-status-messages-and-indicators

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Reading exactly at the lower band edge | ACCEPTABLE; no approaching hint |

## Out of Scope

- Any recalculation of other components (Step 24).
