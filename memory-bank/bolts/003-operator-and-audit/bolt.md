---
id: 003-operator-and-audit
unit: 002-operator-and-audit
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-operator-sign-in
  - 002-role-guard-and-session-expiry
created: '2026-12-01T13:08:48Z'
started: '2026-12-01T14:45:25Z'
completed: '2026-12-01T15:13:58Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-01T14:49:48Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-01T15:09:22Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-01T15:13:58Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 034-project-foundation
enables_bolts:
  - 004-operator-and-audit
  - 019-weighingms-weighing-station-ui
  - 020-weighing-session
  - 032-supervision-and-reports
requires_units:
  - project-foundation
blocks: false
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 003-operator-and-audit

## Overview

Operator sign-in with badge and PIN, sessions and the role guard.

## Objective

Deliver 2 stories of unit `002-operator-and-audit`: operator sign in; role guard and session expiry.

## Stories Included

- **001-operator-sign-in**: operator sign in (Must)
- **002-role-guard-and-session-expiry**: role guard and session expiry (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete (2026-12-01T14:49:48Z) -> implementation-plan.md
- [x] **2. implement**: Complete (2026-12-01T15:09:22Z) -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete (2026-12-01T15:13:58Z) -> tests + test-walkthrough.md

## Expected Outcome

- Operator store and seed users
- sign-in service, token issue and expiry, role guard
- implementation-plan.md, implementation-walkthrough.md, test-walkthrough.md

## Test Expectations

- Unit tests for the policy; API tests for 401 and 403
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 034-project-foundation

### Enables
- 004-operator-and-audit
- 019-weighingms-weighing-station-ui
- 020-weighing-session
- 032-supervision-and-reports

### Units that must exist
- project-foundation

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 2. Workbook steps: Supports Step 25 (operator on records).
