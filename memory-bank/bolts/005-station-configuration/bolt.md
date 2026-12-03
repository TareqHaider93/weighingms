---
id: 005-station-configuration
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-scale-and-rule-configuration
  - 002-configuration-updates-without-redeploy
  - 003-default-tolerance-per-scale
created: 2026-12-01T13:08:48Z
started: 2026-12-01T15:22:00Z
completed: 2026-12-03T12:04:42Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test
requires_bolts:
  - 001-weighing-rules
enables_bolts: []
requires_units:
  - weighing-rules
blocks: false
complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 005-station-configuration

## Overview

Station configuration data: scales, threshold, approaching percentage, default tolerance, updates without redeploy.

## Objective

Deliver 3 stories of unit `003-station-configuration`: scale and rule configuration; configuration updates without redeploy; default tolerance per scale.

## Stories Included

- **001-scale-and-rule-configuration**: scale and rule configuration (Must)
- **002-configuration-updates-without-redeploy**: configuration updates without redeploy (Must)
- **003-default-tolerance-per-scale**: default tolerance per scale (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Approved -> implementation-plan.md
- [x] **2. implement**: Approved -> source code + implementation-walkthrough.md
- [x] **3. test**: Approved -> tests + test-walkthrough.md

## Expected Outcome

- Configuration store, seed, read and update API

## Test Expectations

- API tests; threshold change from 3 to 4 kg takes effect with no restart
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules

### Enables
- None

### Units that must exist
- weighing-rules

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 3. Workbook steps: Configurability requirement (PDF 5.3).

**Open finding from Stage 3.** Bolt 002's `ToleranceRule` measures the percentage in whole percent;
this bolt stores it in basis points. The seeded 0.5% default cannot be expressed in bolt 002's unit.
The two bolts are on separate branches, so this is not fixed here. See `test-walkthrough.md`
(*Finding: the tolerance percentage is in two different units*) for the two ways out and a
recommendation.
