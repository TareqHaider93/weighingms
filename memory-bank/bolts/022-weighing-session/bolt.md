---
id: 022-weighing-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 003-verify-dyestuff-identity
  - 004-confirm-lot-and-container
  - 005-enforce-automatic-scale
  - 006-gate-confirmation
created: 2026-12-01T13:08:48Z
started: 2026-12-04T09:40:00Z
completed: 2026-12-04T15:40:00Z
current_stage: complete
stages_completed: [model, design, adr, implement, test]

requires_bolts: [001-weighing-rules, 002-weighing-rules, 006-station-configuration, 014-device-integration, 015-device-integration, 020-weighing-session]
enables_bolts: [023-weighing-session, 024-weighing-session, 025-weighing-session, 029-weighingms-weighing-station-ui]
requires_units: [weighing-rules, station-configuration, device-integration]
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 022-weighing-session

## Overview

Identity, lot and container preconditions, automatic scale enforcement and confirm gating.

## Objective

Deliver 4 stories of unit `009-weighing-session`: verify dyestuff identity; confirm lot and container; enforce automatic scale; gate confirmation.

## Stories Included

- **003-verify-dyestuff-identity**: verify dyestuff identity (Must)
- **004-confirm-lot-and-container**: confirm lot and container (Must)
- **005-enforce-automatic-scale**: enforce automatic scale (Must)
- **006-gate-confirmation**: gate confirmation (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [x] **1. model**: Complete -> ddd-01-domain-model.md
- [x] **2. design**: Complete -> ddd-02-technical-design.md
- [x] **3. adr (optional)**: Complete -> adr-3-preconditions-belong-to-the-attempt.md
- [x] **4. implement**: Complete -> source code
- [x] **5. test**: Complete -> tests + ddd-03-test-report.md

## Expected Outcome

- Precondition services and the server-side confirmation gate

## Test Expectations

- Unit tests for every precondition; API tests incl. the 94.6 g refusal
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 001-weighing-rules
- 002-weighing-rules
- 006-station-configuration
- 014-device-integration
- 015-device-integration
- 020-weighing-session

### Enables
- 023-weighing-session
- 024-weighing-session
- 025-weighing-session
- 029-weighingms-weighing-station-ui

### Units that must exist
- weighing-rules
- station-configuration
- device-integration

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 9. Workbook steps: Steps 22, 25.

Bolt 022 extends bolt 020's weighing-session aggregate: the preconditions live inside the component
document and the gate is a separate pure module beside the aggregate. The decision to treat the
preconditions as belonging to the attempt rather than to the component is recorded in ADR-3.
