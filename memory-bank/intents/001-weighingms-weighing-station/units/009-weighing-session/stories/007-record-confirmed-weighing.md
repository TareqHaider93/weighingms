---
id: 007-record-confirmed-weighing
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 023-weighing-session
implemented: true
---

# Story: 007-record-confirmed-weighing

## User Story

**As a** lab / QA analyst
**I want** every confirmed weighing stored as an unchangeable record
**So that** I can later see exactly what was weighed for a batch

## Acceptance Criteria

- [ ] **Given** a valid confirmation, **When** it is accepted, **Then** a record stores batch, recipe, chemical, target, actual, tolerance min and max, scale, result, lot, container, tare, operator and time
- [ ] **Given** the record, **When** an update or delete is attempted, **Then** it is impossible; a correction is a new record referencing the original
- [ ] **Given** a second confirmation of the same component, **When** it arrives, **Then** no second record is created
- [ ] **Given** the record is not yet persisted, **When** the UI asks, **Then** it is not shown as WEIGHED

## Requirements

- FR-25 Weighing record
- NFR-05
- NFR-06

## UI/UX Impact

The component becomes WEIGHED with its actual shown, only after the record exists.

Mockup elements: E5 Component row (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: confirm

## Test Expectations

- Vitest unit tests (domain); API tests for immutability and duplicates; an integration test of persist-before-report
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Saved in one transaction with its follow-up entries (data-stack standard).

## Dependencies

### Requires
- 009-weighing-session/006-gate-confirmation

### Enables
- 009-weighing-session/011-complete-batch
- 009-weighing-session/013-resume-interrupted-session

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Database unavailable | Confirmation is refused; nothing looks successful |

## Out of Scope

- Corrections workflow UI.
