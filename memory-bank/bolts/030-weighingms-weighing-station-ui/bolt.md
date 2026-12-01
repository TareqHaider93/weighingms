---
id: 030-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: planned
stories:
  - 010-completion-screen-and-ticket
  - 011-review-completed-batch
created: 2026-12-01T13:02:00Z
started: null
completed: null
current_stage: null
stages_completed: []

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

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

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

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 11. Workbook steps: Steps 26, 27.
