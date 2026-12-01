---
id: 010-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: planned
stories:
  - 007-simulator-panel-and-fault-injection
created: 2026-12-01T13:08:48Z
started: null
completed: null
current_stage: null
stages_completed: []

requires_bolts: [007-dummy-services, 008-dummy-services, 009-dummy-services]
enables_bolts: [015-device-integration]
requires_units: []
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 010-dummy-services

## Overview

Simulator panel and fault injection.

## Objective

Deliver 1 story of unit `004-dummy-services`: simulator panel and fault injection.

## Stories Included

- **007-simulator-panel-and-fault-injection**: simulator panel and fault injection (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Control page and API: dispense, overshoot, reset
- Fault injection for scale, OrgaTEX, scanner, printer; calibration due

## Test Expectations

- API tests; panel smoke check
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 007-dummy-services
- 008-dummy-services
- 009-dummy-services

### Enables
- 015-device-integration

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Enables Step 30 failure scenarios. Separate URL from the operator UI (SC-2).
