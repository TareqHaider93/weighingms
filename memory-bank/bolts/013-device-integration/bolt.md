---
id: 013-device-integration
unit: 006-device-integration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-live-weight-stream
  - 003-tare-command
created: 2026-12-01T13:08:48Z
started: 2026-12-04T12:20:00Z
completed: 2026-12-04T13:40:00Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test

requires_bolts: [008-dummy-services]
enables_bolts: [014-device-integration, 028-weighingms-weighing-station-ui, 029-weighingms-weighing-station-ui]
requires_units: [dummy-services]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 013-device-integration

## Overview

Scale adapter: live weight stream and tare.

## Objective

Deliver 2 stories of unit `006-device-integration`: live weight stream; tare command.

## Stories Included

- **001-live-weight-stream**: live weight stream (Must)
- **003-tare-command**: tare command (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Scale adapter, live weight delivery to the browser, tare command

## Test Expectations

- Adapter tests against the dummy; 200 ms lag check
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 008-dummy-services

### Enables
- 014-device-integration
- 028-weighingms-weighing-station-ui
- 029-weighingms-weighing-station-ui

### Units that must exist
- dummy-services

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Step 21. Transport (polling, SSE, WebSocket) is chosen in the Plan stage and verified against the 200 ms goal.
