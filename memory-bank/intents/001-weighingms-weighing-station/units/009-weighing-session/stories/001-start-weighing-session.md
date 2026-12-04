---
id: 001-start-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 020-weighing-session
implemented: true
---

# Story: 001-start-weighing-session

## User Story

**As a** weighing operator
**I want** a weighing session opened when I start a batch
**So that** my work on this batch is tracked from the first component

## Acceptance Criteria

- [x] **Given** I am signed in and select an eligible batch, **When** I start it, **Then** a session exists for me and the batch status is requested as WEIGHING
- [x] **Given** a session is already open for the batch, **When** another start is attempted, **Then** the existing session is returned, not a second one
- [x] **Given** I am not signed in, **When** I start a batch, **Then** it is refused

## Requirements

- FR-07 Select a chemical
- FR-30 Batch completion

## UI/UX Impact

The header shows the open batch and operator.

Mockup elements: E1 Top bar (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: start session
- OrgaTEX adapter: status WEIGHING

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Aggregate root of the session domain.

## Dependencies

### Requires
- 008-batch-and-recipe/003-select-batch
- 002-operator-and-audit/001-operator-sign-in
- 005-orgatex-integration/003-update-batch-status

### Enables
- 009-weighing-session/002-select-chemical
- 009-weighing-session/013-resume-interrupted-session
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch with a session by another operator | Refused with the owner shown |

## Out of Scope

- Resume after reload (see the resume story).
