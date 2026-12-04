---
id: 016-ticket-and-printing
unit: 007-ticket-and-printing
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-build-weighing-ticket
  - 002-print-ticket-with-retry
  - 003-reprint-ticket
created: 2026-12-01T13:08:48Z
started: 2026-12-04T12:20:00Z
completed: 2026-12-04T13:40:00Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test

requires_bolts: [001-weighing-rules, 004-operator-and-audit, 009-dummy-services]
enables_bolts: [026-weighing-session, 030-weighingms-weighing-station-ui, 031-weighingms-weighing-station-ui]
requires_units: [weighing-rules, operator-and-audit, dummy-services]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 016-ticket-and-printing

## Overview

Ticket builder, printer adapter with retry, and reprint.

## Objective

Deliver 3 stories of unit `007-ticket-and-printing`: build weighing ticket; print ticket with retry; reprint ticket.

## Stories Included

- **001-build-weighing-ticket**: build weighing ticket (Must)
- **002-print-ticket-with-retry**: print ticket with retry (Must)
- **003-reprint-ticket**: reprint ticket (Should)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Ticket builder, printer adapter, print and retry, reprint with audit

## Test Expectations

- Unit tests for the builder; adapter tests with fault injection
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 004-operator-and-audit
- 009-dummy-services

### Enables
- 026-weighing-session
- 030-weighingms-weighing-station-ui
- 031-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules
- operator-and-audit
- dummy-services

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Step 27.
