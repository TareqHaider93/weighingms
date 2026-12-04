---
id: 018-batch-and-recipe
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 003-select-batch
  - 004-load-recipe
created: 2026-12-01T13:08:48Z
started: 2026-12-04T08:15:00Z
completed: 2026-12-04T09:30:00Z
current_stage: complete
stages_completed: [plan, implement, test]

requires_bolts: [015-device-integration, 017-batch-and-recipe]
enables_bolts: [020-weighing-session, 021-weighingms-weighing-station-ui]
requires_units: [device-integration]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 018-batch-and-recipe

## Overview

Batch selection (touch and scan) and recipe loading.

## Objective

Deliver 2 stories of unit `008-batch-and-recipe`: select batch; load recipe.

## Stories Included

- **003-select-batch**: select batch (Must)
- **004-load-recipe**: load recipe (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md (approved 2026-12-04)
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Select API, recipe API

## Test Expectations

- API tests; 3 s timing check
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 015-device-integration
- 017-batch-and-recipe

### Enables
- 020-weighing-session
- 021-weighingms-weighing-station-ui

### Units that must exist
- device-integration

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 7. Workbook steps: Step 19.
