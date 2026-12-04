---
id: 009-quit-component
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 023-weighing-session
implemented: true
---

# Story: 009-quit-component

## User Story

**As a** weighing operator
**I want** to abandon the current attempt on a chemical
**So that** I can start it again cleanly

## Acceptance Criteria

- [ ] **Given** an active component with a running reading, **When** I quit, **Then** the component returns to PENDING and the measurement resets
- [ ] **Given** I quit, **When** it completes, **Then** no weighing record exists and an ABANDON audit event does

## Requirements

- FR-27 Quit a component

## UI/UX Impact

The Quit key (F4).

Mockup elements: E11 Action keys (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: quit component

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Does not leave the batch.

## Dependencies

### Requires
- 009-weighing-session/002-select-chemical
- 002-operator-and-audit/004-audit-event-trail

### Enables
- 011-weighingms-weighing-station-ui/008-weighing-action-keys

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Quit after identity verified | Verification resets |

## Out of Scope

- Abandoning the whole batch (UQ-10).
