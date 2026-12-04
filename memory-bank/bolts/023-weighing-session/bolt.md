---
id: 023-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 007-record-confirmed-weighing
  - 009-quit-component
created: 2026-12-01T13:08:48Z
started: 2026-12-04T11:30:00Z
completed: 2026-12-04T12:55:00Z
current_stage: null
stages_completed: [model, design, adr, implement, test]

requires_bolts: [004-operator-and-audit, 020-weighing-session, 022-weighing-session]
enables_bolts: [026-weighing-session, 027-weighing-session, 029-weighingms-weighing-station-ui]
requires_units: [operator-and-audit]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 023-weighing-session

## Overview

Immutable weighing record and quit.

## Objective

Deliver 2 stories of unit `009-weighing-session`: record confirmed weighing; quit component.

## Stories Included

- **007-record-confirmed-weighing**: record confirmed weighing (Must)
- **009-quit-component**: quit component (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [x] **1. model**: Complete -> ddd-01-domain-model.md
- [x] **2. design**: Complete -> ddd-02-technical-design.md
- [x] **3. adr (optional)**: Complete -> adr-4-the-record-is-written-before-the-session-says-weighed.md
- [x] **4. implement**: Complete -> source code
- [x] **5. test**: Complete -> tests + ddd-03-test-report.md

## Expected Outcome

- Weighing record store, persist-before-report transaction, quit with audit

## Test Expectations

- Unit tests; API tests for immutability and duplicates; integration test of persistence
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 004-operator-and-audit
- 020-weighing-session
- 022-weighing-session

### Enables
- 026-weighing-session
- 027-weighing-session
- 029-weighingms-weighing-station-ui

### Units that must exist
- operator-and-audit

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 10. Workbook steps: Step 25.
