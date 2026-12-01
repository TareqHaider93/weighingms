---
id: 001-weighing-rules
unit: 001-weighing-rules
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 001-quantities-in-milligrams
  - 002-select-scale-by-target
created: '2026-12-01T13:08:48Z'
started: '2026-12-01T14:45:25Z'
completed: '2026-12-01T15:18:44Z'
current_stage: null
stages_completed:
  - name: model
    completed: '2026-12-01T14:49:33Z'
    artifact: ddd-01-domain-model.md
  - name: design
    completed: '2026-12-01T14:57:59Z'
    artifact: ddd-02-technical-design.md
  - name: adr
    completed: '2026-12-01T15:03:13Z'
    artifact: adr-1-quantity-representation.md
  - name: implement
    completed: '2026-12-01T15:14:40Z'
    artifact: src/shared/src/weighing-rules/
  - name: test
    completed: '2026-12-01T15:18:44Z'
    artifact: ddd-03-test-report.md
requires_bolts:
  - 034-project-foundation
enables_bolts:
  - 002-weighing-rules
  - 005-station-configuration
  - 006-station-configuration
  - 007-dummy-services
  - 011-orgatex-integration
  - 016-ticket-and-printing
  - 017-batch-and-recipe
  - 020-weighing-session
  - 022-weighing-session
  - 028-weighingms-weighing-station-ui
requires_units:
  - project-foundation
blocks: false
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 1
---

# Bolt: 001-weighing-rules

## Overview

Model the quantity and scale profile value objects and the automatic scale selection rule.

## Objective

Deliver 2 stories of unit `001-weighing-rules`: quantities in milligrams; select scale by target.

## Stories Included

- **001-quantities-in-milligrams**: quantities in milligrams (Must)
- **002-select-scale-by-target**: select scale by target (Must)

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

- Quantity and ScaleProfile in `src/shared`
- selectScale with configurable threshold
- ddd-01-domain-model.md, ddd-02-technical-design.md, ddd-03-test-report.md

## Test Expectations

- Unit tests first; boundary cases 3.000 / 3.001 kg; 100% statement and branch coverage
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 034-project-foundation

### Enables
- 002-weighing-rules
- 005-station-configuration
- 006-station-configuration
- 007-dummy-services
- 011-orgatex-integration
- 016-ticket-and-printing
- 017-batch-and-recipe
- 020-weighing-session
- 022-weighing-session
- 028-weighingms-weighing-station-ui

### Units that must exist
- project-foundation

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 2. Workbook steps: Foundation for Steps 21, 22. No dependencies; can start first.
