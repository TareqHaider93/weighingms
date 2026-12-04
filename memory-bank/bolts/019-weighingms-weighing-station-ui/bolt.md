---
id: 019-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 001-app-shell-and-status-strip
  - 002-operator-sign-in-screen
created: 2026-12-01T13:08:48Z
started: 2026-12-04T08:09:44Z
completed: null
current_stage: plan
stages_completed: []

requires_bolts: [003-operator-and-audit, 015-device-integration]
enables_bolts: [021-weighingms-weighing-station-ui]
requires_units: [operator-and-audit, device-integration]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 3
---

# Bolt: 019-weighingms-weighing-station-ui

## Overview

UI app shell, status strip and sign-in screen.

## Objective

Deliver 2 stories of unit `011-weighingms-weighing-station-ui`: app shell and status strip; operator sign in screen.

## Stories Included

- **001-app-shell-and-status-strip**: app shell and status strip (Must)
- **002-operator-sign-in-screen**: operator sign in screen (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- React + Vite app, API client, header, status strip, sign-in screen

## Test Expectations

- Component tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 003-operator-and-audit
- 015-device-integration

### Enables
- 021-weighingms-weighing-station-ui

### Units that must exist
- operator-and-audit
- device-integration

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 7. Workbook steps: Step 19. First UI bolt.
