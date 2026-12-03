---
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: complete
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Operator and Audit

## Purpose
Know who is acting and prove what privileged actions were taken: operator and supervisor sign-in, role checks, supervisor re-authentication, and an immutable audit trail.

## Scope
### In Scope
- Operator and supervisor records with roles (OPERATOR, SUPERVISOR), hashed PINs
- Sign-in by badge id plus PIN, short-lived session token
- Supervisor PIN re-entry per privileged action
- Role guard for supervisor-only views
- Audit events: OVERRIDE, ABANDON, REPRINT, CALIBRATION_BLOCK; immutable, queryable
### Out of Scope
- Scanning the badge (006 delivers the event), external directory or SSO, shift handover (UQ-8), the override decision itself (009)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-41 | Operator identification | Must |
| FR-42 | Privileged actions | Must |
| FR-43 | Audit trail | Must |

Supporting: FR-26 (override), FR-27, FR-37, FR-45, FR-46. NFR-09 and NFR-10 are owned here.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Operator | A person who can sign in | operatorId, name, badgeId, role, pinHash, active |
| Session | A signed-in period | sessionId, operatorId, issuedAt, expiresAt |
| AuditEvent | An immutable record of a privileged action | eventId, type, actorId, sessionRef, detail, occurredAt |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| signIn | Badge and PIN to a session | badgeId, pin | session token |
| authorizeSupervisor | Fresh supervisor PIN check | supervisor badge or id, pin | supervisor identity or refusal |
| requireRole | Guard | session, role | allow or refuse |
| recordAudit | Append an event | type, actor, detail | AuditEvent |
| queryAudit | Read events | filters | AuditEvent list |

## Story Summary

- **Total Stories**: 4
- **Must Have**: 4
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [x] **001-operator-sign-in**: operator sign in - Must - Complete
- [x] **002-role-guard-and-session-expiry**: role guard and session expiry - Must - Complete
- [ ] **003-supervisor-authorization**: supervisor authorization - Must - Planned
- [ ] **004-audit-event-trail**: audit event trail - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 012-project-foundation | Workspace, tooling and test setup (bolt 034) |
### Depended By
009 (override, record operator), 010 (role-guarded views), 011 (sign-in screen).
### External Dependencies
None (training uses seeded users).

## Technical Context
- Location: `src/api` auth and audit modules; MongoDB through Prisma behind repositories.
- Interface for identity so a directory or SSO can replace it later (A-9).

## Constraints
- PINs stored hashed; tokens short-lived; neither is ever logged (NFR-09).
- Audit events are immutable: no update or delete path (NFR-10).
- An OPERATOR cannot authorise a supervisor action.

## Success Criteria
### Functional
- [ ] Wrong PIN refused; no weighing without a signed-in operator
- [ ] Operator PIN cannot authorise an override
- [ ] Each privileged action produces one immutable audit event
### Non-Functional
- [ ] No PIN or token in logs
### Quality
- [ ] Unit tests for every business rule, written first; 90% on the application layer

## Planned Bolts

- **003-operator-and-audit** (Simple): 001-operator-sign-in, 002-role-guard-and-session-expiry. Operator sign-in with badge and PIN, sessions and the role guard.
- **004-operator-and-audit** (Simple): 003-supervisor-authorization, 004-audit-event-trail. Supervisor re-authorisation and the immutable audit trail.

## Notes
Judgment call: could be DDD if the PIN and session policy grows (lockout, shifts).
