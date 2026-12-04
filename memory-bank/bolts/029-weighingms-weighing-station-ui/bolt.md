---
id: 029-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 005-weighing-header-and-preconditions
  - 008-weighing-action-keys
  - 009-overshoot-panel-and-override-form
created: 2026-12-01T13:08:48Z
started: 2026-12-04T17:40:00Z
completed: 2026-12-04T20:30:00Z
current_stage: null
stages_completed: [plan, implement, test]

requires_bolts: [013-device-integration, 022-weighing-session, 023-weighing-session, 024-weighing-session, 025-weighing-session, 028-weighingms-weighing-station-ui]
enables_bolts: []
requires_units: [device-integration, weighing-session]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 029-weighingms-weighing-station-ui

## Overview

Preconditions UI, action keys, overshoot panel and override form.

## Objective

Deliver 3 stories of unit `011-weighingms-weighing-station-ui`: weighing header and preconditions; weighing action keys; overshoot panel and override form.

## Stories Included

- **005-weighing-header-and-preconditions**: weighing header and preconditions (Must)
- **008-weighing-action-keys**: weighing action keys (Must)
- **009-overshoot-panel-and-override-form**: overshoot panel and override form (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Header and precondition checks, OK / Re-tare / Quit keys, overshoot panel, override form

## Test Expectations

- Component tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 013-device-integration
- 022-weighing-session
- 023-weighing-session
- 024-weighing-session
- 025-weighing-session
- 028-weighingms-weighing-station-ui

### Enables
- None

### Units that must exist
- device-integration
- weighing-session

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 11. Workbook steps: Steps 20, 24, 25.
