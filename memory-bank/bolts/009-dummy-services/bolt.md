---
id: 009-dummy-services
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 006-dummy-scanner-and-printer
created: 2026-12-01T13:08:48Z
started: 2026-12-04T09:00:00Z
completed: 2026-12-04T10:10:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T09:20:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T09:55:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T10:10:00Z
    artifact: test-walkthrough.md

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

- [x] **1. plan**: Approved -> implementation-plan.md
- [x] **2. implement**: Approved -> source code + implementation-walkthrough.md
- [x] **3. test**: Approved -> tests + test-walkthrough.md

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

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 4. Workbook steps: Steps 16, 27. Scanner contract is proposed (UQ-9).

The scanner delivers its scans through an ordered in-memory event store, and
`GET /api/scanner/events` hands them back. The dummy never judges a code: the
scan type comes from the trigger and the code is delivered as it was read, so an
unknown code reaches the consumer, which handles it as unknown.

The printer renders a posted ticket as deterministic plain text in the prototype's
field order and answers `POST /api/tickets` with the rendered ticket and a
`PRINTED` status. A ticket with a missing field is a 400. The printer's read-back
(`GET /api/tickets`, `GET /api/tickets/:jobId`) is a proposed addition for the
simulator panel of bolt 010.

The printer keeps the exact decimal text of a quantity. Formatting a quantity is
the WeighingMS API's job, so the printed ticket and the ticket on screen agree
only if the API builds the ticket the same way the mockup shows it.
