---
id: 020-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 001-start-weighing-session
  - 002-select-chemical
created: 2026-12-01T13:08:48Z
started: 2026-12-04T09:00:00Z
completed: 2026-12-04T15:30:00Z
current_stage: complete
stages_completed: [model, design, implement, test]

requires_bolts: [001-weighing-rules, 003-operator-and-audit, 012-orgatex-integration, 018-batch-and-recipe]
enables_bolts: [021-weighingms-weighing-station-ui, 022-weighing-session, 023-weighing-session, 027-weighing-session, 028-weighingms-weighing-station-ui]
requires_units: [weighing-rules, operator-and-audit, orgatex-integration, batch-and-recipe]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 020-weighing-session

## Overview

Weighing session aggregate: start and select chemical.

## Objective

Deliver 2 stories of unit `009-weighing-session`: start weighing session; select chemical.

## Stories Included

- **001-start-weighing-session**: start weighing session (Must)
- **002-select-chemical**: select chemical (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [x] **1. model**: Complete -> ddd-01-domain-model.md
- [x] **2. design**: Complete -> ddd-02-technical-design.md
- [ ] **3. adr (optional)**: Skipped -> no decision needed recording
- [x] **4. implement**: Complete -> source code
- [x] **5. test**: Complete -> tests + ddd-03-test-report.md

## Expected Outcome

- Session aggregate and repository, start and select APIs

## Test Expectations

- Unit tests first; API tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 003-operator-and-audit
- 012-orgatex-integration
- 018-batch-and-recipe

### Enables
- 021-weighingms-weighing-station-ui
- 022-weighing-session
- 023-weighing-session
- 027-weighing-session
- 028-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules
- operator-and-audit
- orgatex-integration
- batch-and-recipe

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 8. Workbook steps: Step 23. Starts the core domain.
