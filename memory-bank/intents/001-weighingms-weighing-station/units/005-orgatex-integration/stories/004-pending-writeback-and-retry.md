---
id: 004-pending-writeback-and-retry
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 012-orgatex-integration
implemented: true
---

# Story: 004-pending-writeback-and-retry

## User Story

**As a** weighing operator
**I want** the batch to complete even if OrgaTEX is down, with the write-back kept for retry
**So that** a system outage never stops or loses my work

## Acceptance Criteria

- [ ] **Given** OrgaTEX is unreachable, **When** a batch completes, **Then** the batch is WEIGHED locally and the write-back is PENDING
- [ ] **Given** OrgaTEX has returned, **When** Retry is pressed, **Then** the consumption posts once and shows CONFIRMED
- [ ] **Given** any failure, **When** it occurs, **Then** it is logged with enough detail to diagnose without OrgaTEX access

## Requirements

- FR-34 OrgaTEX unavailable

## UI/UX Impact

Shows PENDING with a Retry control instead of CONFIRMED.

Mockup elements: E12 Summary list (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: consumption (down, then up)

## Test Expectations

- Unit tests; adapter tests with fault injection
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Single pending item per batch; no full offline queue (D-8, D-11).

## Dependencies

### Requires
- 005-orgatex-integration/002-post-consumption-idempotently

### Enables
- 009-weighing-session/011-complete-batch
- 011-weighingms-weighing-station-ui/010-completion-screen-and-ticket
- 011-weighingms-weighing-station-ui/012-error-and-degraded-states

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Retry while still down | Stays PENDING; no data lost |

## Out of Scope

- A sync status screen.
