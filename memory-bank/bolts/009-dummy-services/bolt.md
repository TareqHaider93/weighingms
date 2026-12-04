---
id: 009-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: in-progress
stories:
  - 006-dummy-scanner-and-printer
created: 2026-12-01T13:08:48Z
started: 2026-12-04T09:00:00Z
completed: null
current_stage: implement
stages_completed:
  - name: plan
    completed: 2026-12-04T09:20:00Z
    artifact: implementation-plan.md

requires_bolts: [007-dummy-services]
enables_bolts: [010-dummy-services, 015-device-integration, 016-ticket-and-printing]
requires_units: []
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 2
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 009-dummy-services

## Overview

Dummy scanner (four scan types) and Dummy Printer.

## Objective

Deliver 1 story of unit `004-dummy-services`: dummy scanner and printer.

## Stories Included

- **006-dummy-scanner-and-printer**: dummy scanner and printer (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. plan**: Pending -> implementation-plan.md
- [ ] **2. implement**: Pending -> source code + implementation-walkthrough.md
- [ ] **3. test**: Pending -> tests + test-walkthrough.md

## Expected Outcome

- Scanner events, `POST /api/tickets`

## Test Expectations

- API tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 007-dummy-services

### Enables
- 010-dummy-services
- 015-device-integration
- 016-ticket-and-printing

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 4. Workbook steps: Steps 16, 27. Scanner contract is proposed (UQ-9).
