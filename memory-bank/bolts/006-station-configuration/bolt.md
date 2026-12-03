---
id: 006-station-configuration
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 004-container-master-and-lookup
created: 2026-12-01T13:08:48Z
started: 2026-12-01T15:22:00Z
completed: 2026-12-03T12:09:07Z
current_stage: null
stages_completed:
  - plan
  - implement
  - test
requires_bolts:
  - 001-weighing-rules
enables_bolts:
  - 022-weighing-session
requires_units:
  - weighing-rules
blocks: false
complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 006-station-configuration

## Overview

Container master and lookup with tare.

## Objective

Deliver 1 story of unit `003-station-configuration`: container master and lookup.

## Stories Included

- **004-container-master-and-lookup**: container master and lookup (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Approved -> implementation-plan.md
- [x] **2. implement**: Approved -> source code + implementation-walkthrough.md
- [x] **3. test**: Approved -> tests + test-walkthrough.md

## Expected Outcome

- Container store, seed (C-09, C-11, C-12, D-03, D-05), lookup and validation API

## Test Expectations

- API tests including unknown and out-of-service containers
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules

### Enables
- 022-weighing-session

### Units that must exist
- weighing-rules

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 3. Workbook steps: Container and tare (Step 25 data).
