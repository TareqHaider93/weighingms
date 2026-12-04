---
id: 008-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 004-dummy-scales
  - 005-dummy-scale-scenarios
created: 2026-12-01T13:08:48Z
started: 2026-12-03T15:20:00Z
completed: null
current_stage: test
stages_completed:
  - name: plan
    completed: 2026-12-04T09:00:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T09:30:00Z
    artifact: implementation-walkthrough.md

requires_bolts: [007-dummy-services]
enables_bolts: [010-dummy-services, 013-device-integration]
requires_units: []
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 008-dummy-services

## Overview

Dummy scales (Precision and Heavy-Duty) with streaming readings and scenarios.

## Objective

Deliver 2 stories of unit `004-dummy-services`: dummy scales; dummy scale scenarios.

## Stories Included

- **004-dummy-scales**: dummy scales (Must)
- **005-dummy-scale-scenarios**: dummy scale scenarios (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md (awaiting approval)
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [ ] **3. test**: In progress -> tests + test-walkthrough.md

## Expected Outcome

- Scales API with stable flag and tare
- Scenarios: rise, stall, enter range, overshoot, reset at 10+ readings per second

## Test Expectations

- API tests per endpoint and scenario
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 007-dummy-services

### Enables
- 010-dummy-services
- 013-device-integration

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 4. Workbook steps: Steps 16, 21.
