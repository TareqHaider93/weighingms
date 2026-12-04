---
id: 010-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 007-simulator-panel-and-fault-injection
created: 2026-12-01T13:08:48Z
started: 2026-12-04T13:15:00Z
completed: 2026-12-04T07:15:32Z
current_stage: null
stages_completed:
  - test
requires_bolts:
  - 007-dummy-services
  - 008-dummy-services
  - 009-dummy-services
enables_bolts:
  - 015-device-integration
requires_units: []
blocks: false
complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 010-dummy-services

## Overview

Simulator panel and fault injection.

## Objective

Deliver 1 story of unit `004-dummy-services`: simulator panel and fault injection.

## Stories Included

- **007-simulator-panel-and-fault-injection**: simulator panel and fault injection (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Approved -> implementation-plan.md
- [x] **2. implement**: Approved -> source code + implementation-walkthrough.md
- [x] **3. test**: Approved -> tests + test-walkthrough.md

## Expected Outcome

- Control page and API: dispense, overshoot, reset
- Fault injection for scale, OrgaTEX, scanner, printer; calibration due

## Test Expectations

- API tests; panel smoke check
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 007-dummy-services
- 008-dummy-services
- 009-dummy-services

### Enables
- 015-device-integration

### Units that must exist
- None

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Enables Step 30 failure scenarios. Separate URL from the operator UI (SC-2).

The control API lives under `/api/simulator` and the control page at `/simulator/`, on the
dummy services process. The page is a thin client: every button is a call to the control API, so
the same actions work from curl and from Playwright with the page closed.

A fault is one entry per target, and the targets are the four dummies: `scale`, `orgatex`,
`scanner` and `printer`. A fault makes its dummy unavailable until it is cleared, and the faults
of different dummies do not touch one another. The scale's fault is a disconnection, the concept
it already had; the other three gain an availability flag, because they had none. Every path that
touches a faulted dummy answers `503` in the dummy's own error format.

The calibration state is a boolean beside the due date the scale already carried. A scale due
today is in calibration until the day ends.

The control API and the panel are a proposed contract (UQ-9). Bolt 014 (scale adapter), bolt 015
(device integration) and bolt 018 must treat them as provisional.
