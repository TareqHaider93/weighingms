---
id: 025-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: planned
stories:
  - 010-block-overshoot-and-report-surplus
created: 2026-12-01T13:08:48Z
started: null
completed: null
current_stage: null
stages_completed: []

requires_bolts: [002-weighing-rules, 022-weighing-session]
enables_bolts: [029-weighingms-weighing-station-ui]
requires_units: [weighing-rules]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 3
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 025-weighing-session

## Overview

Overshoot: block, report surplus, no recalculation.

## Objective

Deliver 1 story of unit `009-weighing-session`: block overshoot and report surplus.

## Stories Included

- **010-block-overshoot-and-report-surplus**: block overshoot and report surplus (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [ ] **1. model**: Pending -> ddd-01-domain-model.md
- [ ] **2. design**: Pending -> ddd-02-technical-design.md
- [ ] **3. adr (optional)**: Pending -> adr-{n}-{slug}.md
- [ ] **4. implement**: Pending -> source code
- [ ] **5. test**: Pending -> tests + ddd-03-test-report.md

## Expected Outcome

- Overshoot state and surplus reporting

## Test Expectations

- Unit tests; API tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 002-weighing-rules
- 022-weighing-session

### Enables
- 029-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 10. Workbook steps: Step 24. Requires your Step 24 decision before its Model stage. Any recovery policy beyond blocking is added as a follow-up bolt (D-13).
