---
id: 026-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 011-complete-batch
  - 012-completion-summary-and-review
created: 2026-12-01T13:08:48Z
started: 2026-12-04T15:00:00Z
completed: 2026-12-04T17:00:00Z
current_stage: null
stages_completed: [model, design, adr, implement, test]

requires_bolts: [012-orgatex-integration, 016-ticket-and-printing, 023-weighing-session]
enables_bolts: [030-weighingms-weighing-station-ui, 032-supervision-and-reports]
requires_units: [orgatex-integration, ticket-and-printing]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 026-weighing-session

## Overview

Batch completion, summary and review, with write-back and ticket orchestration.

## Objective

Deliver 2 stories of unit `009-weighing-session`: complete batch; completion summary and review.

## Stories Included

- **011-complete-batch**: complete batch (Must)
- **012-completion-summary-and-review**: completion summary and review (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [x] **1. model**: Complete -> ddd-01-domain-model.md
- [x] **2. design**: Complete -> ddd-02-technical-design.md
- [x] **3. adr (optional)**: Complete -> adr-1-the-record-carries-the-override-as-its-own-field.md, adr-2-the-result-vocabulary-of-an-overridden-record.md
- [x] **4. implement**: Complete -> source code, implementation-walkthrough.md
- [x] **5. test**: Complete -> tests + ddd-03-test-report.md

## Expected Outcome

- Completion service, summary read model, orchestration of units 005 and 007

## Test Expectations

- Unit tests; API tests incl. 4-of-5 refusal; end-to-end of completion with dummies down
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 012-orgatex-integration
- 016-ticket-and-printing
- 023-weighing-session

### Enables
- 030-weighingms-weighing-station-ui
- 032-supervision-and-reports

### Units that must exist
- orgatex-integration
- ticket-and-printing

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (146 files / 2266 tests in the whole workspace)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 11. Workbook steps: Steps 23, 26, 27.
