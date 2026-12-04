---
id: 021-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 003-batch-queue-screen
created: 2026-12-01T13:08:48Z
started: 2026-12-04T10:05:00Z
completed: 2026-12-04T15:45:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T10:05:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T11:20:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T15:45:00Z
    artifact: test-walkthrough.md

requires_bolts: [017-batch-and-recipe, 018-batch-and-recipe, 019-weighingms-weighing-station-ui, 020-weighing-session]
enables_bolts: [030-weighingms-weighing-station-ui, 031-weighingms-weighing-station-ui]
requires_units: [batch-and-recipe, weighing-session]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 3
---

# Bolt: 021-weighingms-weighing-station-ui

## Overview

Batch queue screen, including resume entry.

## Objective

Deliver 1 story of unit `011-weighingms-weighing-station-ui`: batch queue screen.

## Stories Included

- **003-batch-queue-screen**: batch queue screen (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Queue screen with scan prompt, disabled rows with reasons

## Test Expectations

- Component tests; no embedded batch data (workbook Step 19)
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 017-batch-and-recipe
- 018-batch-and-recipe
- 019-weighingms-weighing-station-ui
- 020-weighing-session

### Enables
- 030-weighingms-weighing-station-ui
- 031-weighingms-weighing-station-ui

### Units that must exist
- batch-and-recipe
- weighing-session

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 9. Workbook steps: Step 19.
