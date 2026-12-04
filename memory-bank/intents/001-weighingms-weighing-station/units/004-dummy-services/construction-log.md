---
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
created: 2026-12-01T15:22:00Z
last_updated: 2026-12-04T09:00:00Z
---

# Construction Log: dummy-services

## Original Plan

**From Inception**: bolts planned (see memory-bank/bolts)
**Planned Date**: 2026-12-01T13:09:30Z

## Replanning History

| Date | Action | Change | Reason | Approved |
|------|--------|--------|--------|----------|

## Execution History

| Date | Bolt | Event | Details |
|------|------|-------|---------|
| 2026-12-01T15:22:00Z | 007-dummy-services | started | Stage 1: plan |
| 2026-12-01T15:40:00Z | 007-dummy-services | stage-complete | plan -> implement (plan approved; Compose service deferred (deviation recorded)) |
| 2026-12-03T18:05:00Z | 007-dummy-services | stage-complete | implement -> test (implementation committed; the port variable was renamed to the repository's existing `DUMMY_PORT` and the `Idempotent-Replayed` header was added) |
| 2026-12-03T18:35:00Z | 007-dummy-services | stage-complete | test -> done (Stage 3 approved; 312 unit tests passing over 20 runs; dummy-services module at 96% statements, 95.45% branches and 100% functions; type check, lint and format clean; the workbook's Step 18 calls run against a live server on port 4100) |
| 2026-12-03T18:35:00Z | 007-dummy-services | completed | All 3 stages done; stories 001, 002 and 003 complete |
| 2026-12-03T18:35:00Z | 007-dummy-services | finding | The bolt 003 auth log test asserted that the raw log text does not contain the PIN `4821`, but `pino-http` writes a random UUID request id, so a request id containing those digits failed the test about once in twenty runs. The PIN was never logged. The assertion now parses each log line as JSON and drops the request id before checking. The defect is on every branch that carries the test file and should be merged forward. See `memory-bank/bolts/007-dummy-services/test-walkthrough.md`. |
| 2026-12-03T15:20:00Z | 008-dummy-services | started | Stage 1: plan. The bolt branches from main, which carries bolt 007's dummy services skeleton and the Dummy OrgaTEX. |
| 2026-12-04T09:00:00Z | 008-dummy-services | stage-complete | plan -> implement (plan approved; the stall landing point was moved from `target - 0.4 x tolerance` to `target - 1.5 x tolerance`, because the story requires the weight to stay **below** the acceptable range, and `enter-range` was added as the fifth scenario the unit brief names) |
