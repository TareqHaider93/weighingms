---
id: 015-device-integration
unit: 006-device-integration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 006-scanner-events
  - 007-device-status-aggregate
created: 2026-12-01T13:08:48Z
started: 2026-12-04T13:20:00Z
completed: 2026-12-04T13:55:00Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test

requires_bolts: [009-dummy-services, 010-dummy-services]
enables_bolts: [018-batch-and-recipe, 019-weighingms-weighing-station-ui, 022-weighing-session]
requires_units: [dummy-services]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 015-device-integration

## Overview

Scanner adapter events and the device status aggregate.

## Objective

Deliver 2 stories of unit `006-device-integration`: scanner events; device status aggregate.

## Stories Included

- **006-scanner-events**: scanner events (Must)
- **007-device-status-aggregate**: device status aggregate (Should)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Scanner adapter, scan events, device status service

## Test Expectations

- Adapter tests with fault injection
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 009-dummy-services
- 010-dummy-services

### Enables
- 018-batch-and-recipe
- 019-weighingms-weighing-station-ui
- 022-weighing-session

### Units that must exist
- dummy-services

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 6. Workbook steps: Steps 19, 30.
