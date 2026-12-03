---
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
created: 2026-12-03T20:00:00Z
last_updated: 2026-12-04T01:05:00Z
---

# Construction Log: batch-and-recipe

## Original Plan

**From Inception**: bolts planned (see memory-bank/bolts)
**Planned Date**: 2026-12-01T13:08:48Z

## Replanning History

| Date | Action | Change | Reason | Approved |
|------|--------|--------|--------|----------|

## Execution History

| Date | Bolt | Event | Details |
|------|------|-------|---------|
| 2026-12-03T19:50:00Z | 017-batch-and-recipe | started | Stage 1: plan. The bolt branches from merged main, which already carries bolt 011's adapter. |
| 2026-12-03T20:00:00Z | 017-batch-and-recipe | plan approved | All four decisions approved as proposed: the adapter's port is widened, `WEIGHED` is not selectable here, the reason text is fixed, and the start check is a service method rather than a route. |
| 2026-12-03T20:20:00Z | 017-batch-and-recipe | implemented | Stage 2: the eligibility rule, the queue service, `GET /batches`, and the widening of the OrgaTEX adapter with `getAllBatches()` and a `status` on the batch summary. |
| 2026-12-03T20:45:00Z | 017-batch-and-recipe | tested | Stage 3: 27 new tests, the full suite at 649 tests, the type check, the lint and the format check all clean, and the queue read against a live Dummy OrgaTEX. One test was wrong when first written and was corrected against the plan: an unknown status is passed on, not refused. |
| 2026-12-04T01:05:00Z | 017-batch-and-recipe | completed | The queue and the eligibility rule are done. The rest of unit 008 — selecting a batch and loading its recipe — is bolt 018. |
