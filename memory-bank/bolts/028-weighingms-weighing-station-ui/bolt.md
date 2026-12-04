---
id: 028-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 004-recipe-rail
  - 006-live-readout-and-band-bar
  - 007-status-messages-and-indicators
created: 2026-12-01T13:08:48Z
started: 2026-12-04T16:05:00Z
completed: 2026-12-04T16:20:00Z
current_stage: null
stages_completed: [plan, implement, test]

requires_bolts: [001-weighing-rules, 002-weighing-rules, 013-device-integration, 014-device-integration, 020-weighing-session]
enables_bolts: [029-weighingms-weighing-station-ui]
requires_units: [weighing-rules, device-integration, weighing-session]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 3
---

# Bolt: 028-weighingms-weighing-station-ui

## Overview

Recipe rail, live readout with band bar, and status messages and indicators.

## Objective

Deliver 3 stories of unit `011-weighingms-weighing-station-ui`: recipe rail; live readout and band bar; status messages and indicators.

## Stories Included

- **004-recipe-rail**: recipe rail (Must)
- **006-live-readout-and-band-bar**: live readout and band bar (Must)
- **007-status-messages-and-indicators**: status messages and indicators (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Recipe rail, readout cells, progress bar with band and target, status line and hints

## Test Expectations

- Component tests; greyscale check
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 002-weighing-rules
- 013-device-integration
- 014-device-integration
- 020-weighing-session

### Enables
- 029-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules
- device-integration
- weighing-session

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 9. Workbook steps: Steps 20, 21, 22.
