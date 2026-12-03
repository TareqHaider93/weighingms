---
id: 017-batch-and-recipe
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-batch-queue-listing
  - 002-batch-eligibility-rule
created: 2026-12-01T13:08:48Z
started: 2026-12-03T19:50:00Z
completed: 2026-12-03T21:00:00Z
current_stage: complete
stages_completed: [plan, implement, test]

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

- [x] **1. plan**: Written -> implementation-plan.md (approved 2026-12-03)
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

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

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Step 19.

The adapter's port was widened in this bolt, before any code was written: `getAllBatches()` was added and
`OrgatexBatchSummary` gained `status`, because bolt 011's `getReleasedBatches()` filters to `RELEASED` and
drops the status, so the queue could never show a queued batch or the reason "Not released". The change is
additive and `getReleasedBatches()` is unchanged. The eligibility rule stays in unit 008, not in the adapter.
