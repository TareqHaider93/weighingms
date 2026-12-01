---
id: 002-role-guard-and-session-expiry
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T12:56:46Z'
assigned_bolt: 003-operator-and-audit
implemented: true
---

# Story: 002-role-guard-and-session-expiry

## User Story

**As a** supervisor
**I want** supervisor-only functions to be unavailable to operators
**So that** privileged actions stay with the right people

## Acceptance Criteria

- [ ] **Given** an OPERATOR session, **When** a supervisor-only route is requested, **Then** it is refused with 403
- [ ] **Given** an expired token, **When** any route is requested, **Then** it is refused with 401
- [ ] **Given** I sign out, **When** my token is used again, **Then** it is refused

## Requirements

- FR-42 Privileged actions

## UI/UX Impact

Hides or disables supervisor screens for operators.

## API Dependencies

- WeighingMS API: guarded routes

## Test Expectations

- API tests for 401, 403 and expiry
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Short-lived tokens; no token in logs (NFR-09).

## Dependencies

### Requires
- 002-operator-and-audit/001-operator-sign-in

### Enables
- 010-supervision-and-reports/001-supervisor-progress-view

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Token for a deactivated operator | Refused |

## Out of Scope

- Per-route permission matrix beyond two roles.
