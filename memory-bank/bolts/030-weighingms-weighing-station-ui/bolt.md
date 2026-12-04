---
id: 030-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 010-completion-screen-and-ticket
  - 011-review-completed-batch
created: 2026-12-01T13:08:48Z
started: 2026-12-04T16:20:00Z
completed: 2026-12-04T18:10:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T16:35:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T17:35:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T18:10:00Z
    artifact: test-walkthrough.md

requires_bolts: [012-orgatex-integration, 016-ticket-and-printing, 021-weighingms-weighing-station-ui, 026-weighing-session]
enables_bolts: []
requires_units: [orgatex-integration, ticket-and-printing, weighing-session]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 030-weighingms-weighing-station-ui

## Overview

Completion screen, ticket, and review of completed batches.

## Objective

Deliver 2 stories of unit `011-weighingms-weighing-station-ui`: completion screen and ticket; review completed batch.

## Stories Included

- **010-completion-screen-and-ticket**: completion screen and ticket (Must)
- **011-review-completed-batch**: review completed batch (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Completion and ticket screen, write-back status, review mode

## Test Expectations

- Component tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 012-orgatex-integration
- 016-ticket-and-printing
- 021-weighingms-weighing-station-ui
- 026-weighing-session

### Enables
- None

### Units that must exist
- orgatex-integration
- ticket-and-printing
- weighing-session

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 12. Workbook steps: Steps 26, 27.
