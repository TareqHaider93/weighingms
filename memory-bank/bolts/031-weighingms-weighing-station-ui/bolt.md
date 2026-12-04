---
id: 031-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 012-error-and-degraded-states
  - 014-accessibility-touch-and-strings
created: 2026-12-01T13:08:48Z
started: 2026-12-04T16:10:00Z
completed: 2026-12-04T16:35:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T16:10:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T16:25:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T16:35:00Z
    artifact: test-walkthrough.md

requires_bolts: [012-orgatex-integration, 014-device-integration, 016-ticket-and-printing, 021-weighingms-weighing-station-ui]
enables_bolts: []
requires_units: [orgatex-integration, device-integration, ticket-and-printing]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 031-weighingms-weighing-station-ui

## Overview

Error and degraded states, and accessibility, touch and strings.

## Objective

Deliver 2 stories of unit `011-weighingms-weighing-station-ui`: error and degraded states; accessibility touch and strings.

## Stories Included

- **012-error-and-degraded-states**: error and degraded states (Must)
- **014-accessibility-touch-and-strings**: accessibility touch and strings (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete -> implementation-plan.md
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- Failure banners and states, touch size, text table, escaping

## Test Expectations

- Component tests; fault-injection checks (when approved)
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 012-orgatex-integration
- 014-device-integration
- 016-ticket-and-printing
- 021-weighingms-weighing-station-ui

### Enables
- None

### Units that must exist
- orgatex-integration
- device-integration
- ticket-and-printing

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 10. Workbook steps: Step 30.
