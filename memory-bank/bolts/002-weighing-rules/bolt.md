---
id: 002-weighing-rules
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: in-progress
stories:
  - 003-tolerance-and-acceptable-range
  - 004-classify-weight
  - 005-hints-and-surplus
created: 2026-12-01T13:08:48Z
started: 2026-12-01T15:22:00Z
completed: null
current_stage: adr
stages_completed: [model, design]

requires_bolts: [001-weighing-rules]
enables_bolts: [022-weighing-session, 025-weighing-session, 028-weighingms-weighing-station-ui]
requires_units: []
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 1
---

# Bolt: 002-weighing-rules

## Overview

Model tolerance, classification, hints and surplus.

## Objective

Deliver 3 stories of unit `001-weighing-rules`: tolerance and acceptable range; classify weight; hints and surplus.

## Stories Included

- **003-tolerance-and-acceptable-range**: tolerance and acceptable range (Must)
- **004-classify-weight**: classify weight (Must)
- **005-hints-and-surplus**: hints and surplus (Should)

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

- ToleranceRule, WeighingTarget, WeightResult
- classify, hints, surplus
- DDD stage artifacts

## Test Expectations

- Unit tests first; workbook cases 93.4/93.5/94.0/94.5/94.6 g and the PDF 1.000 kg example; 100% coverage
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules

### Enables
- 022-weighing-session
- 025-weighing-session
- 028-weighingms-weighing-station-ui

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 3. Workbook steps: Step 22 (tolerance tests).
