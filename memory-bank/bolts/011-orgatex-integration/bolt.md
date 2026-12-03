---
id: 011-orgatex-integration
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-orgatex-adapter-reads
created: 2026-12-01T13:08:48Z
started: 2026-12-03T18:55:00Z
completed: 2026-12-03T19:40:00Z
current_stage: complete
stages_completed: [plan, implement, test]

requires_bolts: [001-weighing-rules, 007-dummy-services]
enables_bolts: [012-orgatex-integration, 017-batch-and-recipe]
requires_units: [weighing-rules, dummy-services]
blocks: false

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 011-orgatex-integration

## Overview

OrgaTEX adapter reads with validation and translation to milligrams.

## Objective

Deliver 1 story of unit `005-orgatex-integration`: orgatex adapter reads.

## Stories Included

- **001-orgatex-adapter-reads**: orgatex adapter reads (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md (approved)
- [x] **2. implement**: Done -> source code + implementation-walkthrough.md
- [x] **3. test**: Done -> tests + test-walkthrough.md

## Expected Outcome

- OrgaTEX adapter port and training implementation (read side)

## Test Expectations

- Unit tests for translation; adapter tests against the dummy
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 007-dummy-services

### Enables
- 012-orgatex-integration
- 017-batch-and-recipe

### Units that must exist
- weighing-rules
- dummy-services

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 4. Workbook steps: Feeds Step 19.

The adapter reads batches and recipes over HTTP and translates them into whole milligrams. It is a service,
not a route: unit 008's bolt 017 is its first consumer. The write side (posting consumption, updating the
status) is bolt 012.
