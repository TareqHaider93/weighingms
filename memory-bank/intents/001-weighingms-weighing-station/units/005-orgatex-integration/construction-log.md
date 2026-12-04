---
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
created: 2026-12-03T18:55:00Z
last_updated: 2026-12-04T06:40:00Z
---

# Construction Log: orgatex-integration

## Original Plan

**From Inception**: bolts planned (see memory-bank/bolts)
**Planned Date**: 2026-12-01T13:09:30Z

## Replanning History

| Date | Action | Change | Reason | Approved |
|------|--------|--------|--------|----------|

## Execution History

| Date | Bolt | Event | Details |
|------|------|-------|---------|
| 2026-12-03T18:55:00Z | 011-orgatex-integration | started | Stage 1: plan. The bolt branches from bolt 007, unlike bolts 005 and 006 which only overlap with it: the adapter's tests need the dummy's wire format. |
| 2026-12-03T19:05:00Z | 011-orgatex-integration | plan approved | All four decisions approved as proposed: the two-call port, 503 for unavailable and 502 for an invalid response, a fixed 5-second timeout, and no route in this bolt. |
| 2026-12-03T19:20:00Z | 011-orgatex-integration | implemented | Stage 2: the adapter, its business types, its port, its typed errors and its test double. `ORGTEX_BASE_URL` added to the configuration. |
| 2026-12-03T19:35:00Z | 011-orgatex-integration | tested | Stage 3: 24 adapter tests, the full suite at 341 tests, ten consecutive clean runs, the type check, the lint and the format check all clean, and the adapter read against a live Dummy OrgaTEX. One defect found and fixed: a malformed batch was dropped instead of refused. |
| 2026-12-03T19:40:00Z | 011-orgatex-integration | completed | The read side of unit 005 is done. The write side is bolt 012, and unit 008's bolt 017 is the adapter's first consumer. |
| 2026-12-04T06:19:42Z | 012-orgatex-integration | started | Stage 1: plan. The write side of unit 005: idempotent consumption posting, batch status updates, and a pending write-back that survives an outage. |
| 2026-12-04T06:25:00Z | 012-orgatex-integration | plan approved | The one finding that touches other bolts: `OrgatexPort` is not widened. The write calls live in a new `OrgatexWritePort` that extends it, so bolt 011's adapter and bolt 017's queue fakes are untouched. The idempotency key is a versioned digest of the session and the batch; the pending store keeps one item per batch; a failed posting is a PENDING result, never an exception. |
| 2026-12-04T06:32:00Z | 012-orgatex-integration | implemented | Stage 2: the adapter's write calls (consumption posting with the key in the header, status update), the write-back service with the pending/retry state machine, the four `/writeback` routes, and the live check against the Dummy OrgaTEX. |
| 2026-12-04T06:38:00Z | 012-orgatex-integration | tested | Stage 3: 59 new tests, the full suite at 721 tests over five consecutive clean runs, the type check, the lint and the format check all clean. The write-back folder covers 98.94% of statements and 94.54% of branches. The whole cycle was proved against a live Dummy OrgaTEX: the status moved RELEASED → WEIGHING → WEIGHED, one consumption record with five components, no second record on a repeated posting, PENDING while the outside system was down, and CONFIRMED on the retry when it came back. |
| 2026-12-04T06:40:00Z | 012-orgatex-integration | completed | Unit 005 is done. The known gap, recorded rather than hidden: the pending store is in memory, so a restart during an outage would lose the pending item; the interface is in place for the durable store. |
