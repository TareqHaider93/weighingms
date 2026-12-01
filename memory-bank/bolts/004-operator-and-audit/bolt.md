---
id: 004-operator-and-audit
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 003-supervisor-authorization
  - 004-audit-event-trail
created: 2026-12-01T13:08:48Z
started: 2026-12-01T15:22:00Z
completed: null
current_stage: implement
stages_completed: [plan]

requires_bolts: [003-operator-and-audit]
enables_bolts: [016-ticket-and-printing, 023-weighing-session, 024-weighing-session, 032-supervision-and-reports]
requires_units: []
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 004-operator-and-audit

## Overview

Supervisor re-authorisation and the immutable audit trail.

## Objective

Deliver 2 stories of unit `002-operator-and-audit`: supervisor authorization; audit event trail.

## Stories Included

- **003-supervisor-authorization**: supervisor authorization (Must)
- **004-audit-event-trail**: audit event trail (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- authorize-supervisor service
- audit event store with no update or delete, query API

## Test Expectations

- Unit tests; API tests for immutability and operator-PIN refusal
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 003-operator-and-audit

### Enables
- 016-ticket-and-printing
- 023-weighing-session
- 024-weighing-session
- 032-supervision-and-reports

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 3. Workbook steps: Supports the override and Step 25.
