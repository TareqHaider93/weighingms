---
id: 007-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 001-dummy-services-skeleton
  - 002-dummy-orgatex-batches-and-recipes
  - 003-dummy-orgatex-consumption-and-status
created: 2026-12-01T13:08:48Z
started: 2026-12-01T15:22:00Z
completed: null
current_stage: implement
stages_completed: [plan]

requires_bolts: [001-weighing-rules]
enables_bolts: [008-dummy-services, 009-dummy-services, 010-dummy-services, 011-orgatex-integration]
requires_units: [weighing-rules]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 007-dummy-services

## Overview

Dummy services skeleton and the Dummy OrgaTEX with seed data, consumption and status.

## Objective

Deliver 3 stories of unit `004-dummy-services`: dummy services skeleton; dummy orgatex batches and recipes; dummy orgatex consumption and status.

## Stories Included

- **001-dummy-services-skeleton**: dummy services skeleton (Must)
- **002-dummy-orgatex-batches-and-recipes**: dummy orgatex batches and recipes (Must)
- **003-dummy-orgatex-consumption-and-status**: dummy orgatex consumption and status (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- `dummy-services` entry point and Compose service
- GET batches, batch, recipe; POST consumption (idempotent); status update
- Seed B-24187, B-24188, B-24190, B-24191

## Test Expectations

- API tests, the workbook's curl calls (Step 18); idempotency test
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules

### Enables
- 008-dummy-services
- 009-dummy-services
- 010-dummy-services
- 011-orgatex-integration

### Units that must exist
- weighing-rules

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 3. Workbook steps: Steps 16, 17, 18. First dummy bolt; unblocks the integration units.
