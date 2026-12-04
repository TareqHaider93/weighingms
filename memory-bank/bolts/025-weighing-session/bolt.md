---
id: 025-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 010-block-overshoot-and-report-surplus
created: 2026-12-01T13:08:48Z
started: 2026-12-04T14:20:00Z
completed: 2026-12-04T16:30:00Z
current_stage: null
stages_completed: [model, design, adr, implement, test]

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

- [x] **1. model**: Complete -> ddd-01-domain-model.md
- [x] **2. design**: Complete -> ddd-02-technical-design.md
- [x] **3. adr (optional)**: Complete -> adr-4-percentages-cross-at-the-api-edge.md
- [x] **4. implement**: Complete -> source code
- [x] **5. test**: Complete -> tests + ddd-03-test-report.md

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

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 10. Workbook steps: Step 24. Requires your Step 24 decision before its Model stage. Any recovery policy beyond blocking is added as a follow-up bolt (D-13).

Bolt 025 adds the overshoot block and the surplus report to bolt 022's weighing session. The
aggregate is **not** extended: the surplus is derived from the live reading every time it is asked
for, so the story's edge case — the weight returns into range after the operator removes material —
holds by construction. The arithmetic is the shared kernel's own (`classify` and `acceptableRange`);
the API does not re-derive it. The reading judgement is shared between the gate and the report
through `judgeReading`, so the two can never disagree about the same reading.

The scope of this bolt is blocking and surplus reporting only. **The recovery policy (D-13) is a
follow-up**: no recalculation, no change to any other component's target, and no record of the
overshoot. Re-tare belongs to bolt 015 (FR-18), Quit to bolt 023 and the supervisor override to
bolt 024; the report's message names those three ways out but implements none of them.

The percentage unit mismatch is resolved at the API's edge and recorded in ADR-4: the configuration
holds basis points, the kernel works in whole percent, the conversion crosses downwards
(basis points ÷ 100), and a configured value that is not a whole percent is **refused**, never
rounded. The kernel is unchanged. Only the approaching percentage crosses in this bolt; the
tolerance's default percentage never does, because the recipe always carries the tolerance.
