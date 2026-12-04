---
id: 008-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 004-dummy-scales
  - 005-dummy-scale-scenarios
created: 2026-12-01T13:08:48Z
started: 2026-12-03T15:20:00Z
completed: 2026-12-04T09:45:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T09:00:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T09:30:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T09:45:00Z
    artifact: test-walkthrough.md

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
- [x] **3. test**: Complete -> tests + test-walkthrough.md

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

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 4. Workbook steps: Steps 16, 21.

The plan's stall landing point moved from `target - 0.4 x tolerance` to `target - 1.5 x tolerance`. The
story requires a stall to stay *below* the acceptable range, and `target - 0.4 x tolerance` is inside it.
`enter-range` was added as the fifth scenario, which the unit brief names and the prototype's two buttons
do not cover; it lands exactly on the target.

The scenario control is a proposed contract (UQ-9), like bolt 007's status update and consumption
read-back. The OrgaTEX and scale adapters must treat it as provisional. The endpoint shape may change
when unit 006's adapter is written; only `scale-routes.ts` would change.

The dummy's scales are declared with the shared `createScaleProfile`, and
`src/api/tests/scale-profile-consistency.test.ts` asserts the numbers equal the station's seed
configuration's. The test sits outside the dummy's tree because the ESLint boundary keeps the dummy free
of API business logic, and that folder is the one place where both sides may be known at once.

No separate `POST /api/scales/:scaleId/reset` route was built: `reset` is one of the five scenarios the
unit brief names, and it does the same job through the scenario endpoint.
