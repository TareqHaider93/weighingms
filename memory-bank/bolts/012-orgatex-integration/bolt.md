---
id: 012-orgatex-integration
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 002-post-consumption-idempotently
  - 003-update-batch-status
  - 004-pending-writeback-and-retry
created: 2026-12-01T13:08:48Z
started: 2026-12-04T06:19:42Z
completed: 2026-12-04T06:40:00Z
current_stage: null
stages_completed:
  - name: plan
    completed: 2026-12-04T06:19:42Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-12-04T06:32:00Z
    artifact: implementation-walkthrough.md
  - name: test
    completed: 2026-12-04T06:38:00Z
    artifact: test-walkthrough.md

requires_bolts: [011-orgatex-integration]
enables_bolts: [020-weighing-session, 026-weighing-session, 030-weighingms-weighing-station-ui, 031-weighingms-weighing-station-ui]
requires_units: []
blocks: false

complexity:
  avg_complexity: 3
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 012-orgatex-integration

## Overview

Idempotent write-back, status updates, and PENDING with retry.

## Objective

Deliver 3 stories of unit `005-orgatex-integration`: post consumption idempotently; update batch status; pending writeback and retry.

## Stories Included

- **002-post-consumption-idempotently**: post consumption idempotently (Must)
- **003-update-batch-status**: update batch status (Must)
- **004-pending-writeback-and-retry**: pending writeback and retry (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md
- [x] **2. implement**: Done -> source code + implementation-walkthrough.md
- [x] **3. test**: Done -> tests + test-walkthrough.md

## Expected Outcome

- Consumption posting with idempotency key, status update, pending store and retry

## Test Expectations

- Unit tests for idempotency; adapter tests with fault injection
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 011-orgatex-integration

### Enables
- 020-weighing-session
- 026-weighing-session
- 030-weighingms-weighing-station-ui
- 031-weighingms-weighing-station-ui

### Units that must exist
- None

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 5. Workbook steps: Step 26.

The write side of unit 005. The read port was **not** widened: `OrgatexPort` keeps its three read
methods byte-for-byte, and the write calls live in a new `OrgatexWritePort` that extends it. Bolt
011's adapter and bolt 017's queue fakes are therefore untouched, which was the point.

The idempotency key is a versioned SHA-256 digest of the session and the batch, so the same
completion posted twice produces the same key and two different weighings never collide. A posting
the outside system rejects is answered PENDING and kept with everything a retry needs; the retry
repeats the stored posting under the same key, so it creates no second record.

The known gap, recorded rather than hidden: the pending store is in memory, so a restart during an
outage would lose the pending item. The `PendingWritebackRepository` interface is in place for the
durable store.
