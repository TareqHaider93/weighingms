---
id: 001-operator-sign-in
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T12:56:46Z'
assigned_bolt: 003-operator-and-audit
implemented: true
---

# Story: 001-operator-sign-in

## User Story

**As a** weighing operator
**I want** to sign in with my badge and PIN
**So that** every weighing is attributed to me

## Acceptance Criteria

- [ ] **Given** a valid badge and PIN, **When** I sign in, **Then** a session is issued and my name is available
- [ ] **Given** a wrong PIN, **When** I sign in, **Then** access is refused and no session exists
- [ ] **Given** an inactive operator, **When** I sign in, **Then** access is refused
- [ ] **Given** a stored operator, **When** the database is inspected, **Then** the PIN is stored only as a hash

## Requirements

- FR-41 Operator identification

## UI/UX Impact

Provides the identity shown in the top bar.

Mockup elements: E1 Top bar (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: sign-in

## Test Expectations

- Vitest unit tests for the policy; API tests for sign-in
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Identity sits behind an interface so a directory can replace it later (A-9).

## Dependencies

### Requires
- None

### Enables
- 002-operator-and-audit/002-role-guard-and-session-expiry
- 002-operator-and-audit/003-supervisor-authorization
- 002-operator-and-audit/004-audit-event-trail
- 009-weighing-session/001-start-weighing-session
- 011-weighingms-weighing-station-ui/002-operator-sign-in-screen

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Repeated wrong PINs | Lockout policy is an open question (UQ-8) |

## Out of Scope

- SSO, shift handover.
