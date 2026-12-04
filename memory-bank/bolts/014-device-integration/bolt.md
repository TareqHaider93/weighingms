---
id: 014-device-integration
unit: 006-device-integration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 002-reading-stability
  - 004-scale-unavailable-detection
  - 005-scale-calibration-status
created: 2026-12-01T13:08:48Z
started: 2026-12-04T13:20:00Z
completed: 2026-12-04T13:55:00Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test

requires_bolts: [013-device-integration]
enables_bolts: [022-weighing-session, 028-weighingms-weighing-station-ui, 031-weighingms-weighing-station-ui]
requires_units: []
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 014-device-integration

## Overview

Stability, scale-unavailable detection and calibration status.

## Objective

Deliver 3 stories of unit `006-device-integration`: reading stability; scale unavailable detection; scale calibration status.

## Stories Included

- **002-reading-stability**: reading stability (Should)
- **004-scale-unavailable-detection**: scale unavailable detection (Must)
- **005-scale-calibration-status**: scale calibration status (Should)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Stable flag handling, 2 s unavailable detection, calibration state

## Test Expectations

- Adapter tests with fault injection
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 013-device-integration

### Enables
- 022-weighing-session
- 028-weighingms-weighing-station-ui
- 031-weighingms-weighing-station-ui

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 6. Workbook steps: Steps 21, 30.
