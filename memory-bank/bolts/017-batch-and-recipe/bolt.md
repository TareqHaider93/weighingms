---
id: 017-batch-and-recipe
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 001-batch-queue-listing
  - 002-batch-eligibility-rule
created: 2026-12-01T13:08:48Z
started: 2026-12-03T19:50:00Z
completed: null
current_stage: plan
stages_completed: []

requires_bolts: [001-weighing-rules, 011-orgatex-integration]
enables_bolts: [018-batch-and-recipe, 021-weighingms-weighing-station-ui]
requires_units: [weighing-rules, orgatex-integration]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 017-batch-and-recipe

## Overview

Batch queue and eligibility.

## Objective

Deliver 2 stories of unit `008-batch-and-recipe`: batch queue listing; batch eligibility rule.

## Stories Included

- **001-batch-queue-listing**: batch queue listing (Must)
- **002-batch-eligibility-rule**: batch eligibility rule (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md (awaiting approval)
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Queue API with eligibility and reasons

## Test Expectations

- Unit tests for eligibility; API tests incl. 409
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 011-orgatex-integration

### Enables
- 018-batch-and-recipe
- 021-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules
- orgatex-integration

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Step 19.
