---
id: 032-supervision-and-reports
unit: 010-supervision-and-reports
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: planned
stories:
  - 001-supervisor-progress-view
  - 002-period-exception-report
created: 2026-12-01T13:08:48Z
started: null
completed: null
current_stage: null
stages_completed: []

requires_bolts: [003-operator-and-audit, 004-operator-and-audit, 024-weighing-session, 026-weighing-session]
enables_bolts: [033-weighingms-weighing-station-ui]
requires_units: [operator-and-audit, weighing-session]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 032-supervision-and-reports

## Overview

Supervisor progress view and period report APIs.

## Objective

Deliver 2 stories of unit `010-supervision-and-reports`: supervisor progress view; period exception report.

## Stories Included

- **001-supervisor-progress-view**: supervisor progress view (Should)
- **002-period-exception-report**: period exception report (Should)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Read models and supervisor-only APIs

## Test Expectations

- API tests including role refusal
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 003-operator-and-audit
- 004-operator-and-audit
- 024-weighing-session
- 026-weighing-session

### Enables
- 033-weighingms-weighing-station-ui

### Units that must exist
- operator-and-audit
- weighing-session

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 12. Workbook steps: Optional extras (D-11). Should priority.
