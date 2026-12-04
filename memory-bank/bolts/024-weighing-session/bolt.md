---
id: 024-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 008-supervisor-override
created: 2026-12-01T13:08:48Z
started: 2026-12-04T09:30:00Z
completed: 2026-12-04T12:45:00Z
current_stage: null
stages_completed: [model, design, implement, test]

requires_bolts: [004-operator-and-audit, 022-weighing-session]
enables_bolts: [029-weighingms-weighing-station-ui, 032-supervision-and-reports]
requires_units: [operator-and-audit]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 024-weighing-session

## Overview

Supervisor override.

## Objective

Deliver 1 story of unit `009-weighing-session`: supervisor override.

## Stories Included

- **008-supervisor-override**: supervisor override (Must)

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

- Override flow with supervisor PIN, reason, OVERRIDDEN result and audit

## Test Expectations

- Unit tests; API tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 004-operator-and-audit
- 022-weighing-session

### Enables
- 029-weighingms-weighing-station-ui
- 032-supervision-and-reports

### Units that must exist
- operator-and-audit

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 10. Workbook steps: Step 25 (authorized exception).
