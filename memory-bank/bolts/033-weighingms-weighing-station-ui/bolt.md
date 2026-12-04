---
id: 033-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 013-supervisor-screens
created: 2026-12-01T13:08:48Z
started: 2026-12-04T18:50:00Z
completed: 2026-12-04T19:40:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T19:00:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T19:30:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T19:40:00Z
    artifact: test-walkthrough.md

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

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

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

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 13. Workbook steps: Optional extras (D-11). Should priority.
