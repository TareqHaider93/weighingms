---
id: 033-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: planned
stories:
  - 013-supervisor-screens
created: 2026-12-01T13:08:48Z
started: null
completed: null
current_stage: null
stages_completed: []

requires_bolts: [032-supervision-and-reports]
enables_bolts: []
requires_units: [supervision-and-reports]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 033-weighingms-weighing-station-ui

## Overview

Supervisor screens.

## Objective

Deliver 1 story of unit `011-weighingms-weighing-station-ui`: supervisor screens.

## Stories Included

- **013-supervisor-screens**: supervisor screens (Should)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Progress and report screens

## Test Expectations

- Component tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 032-supervision-and-reports

### Enables
- None

### Units that must exist
- supervision-and-reports

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 13. Workbook steps: Optional extras (D-11). Should priority.
