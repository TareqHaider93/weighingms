---
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
created: 2026-12-01T15:22:00Z
last_updated: 2026-12-04T10:15:00Z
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
| 2026-12-04T09:30:00Z | 008-dummy-services | stage-complete | implement -> test (implementation committed; the tare is now taken from the weight the scale is showing, so the net reading is exactly zero; the scenario runs on an injected timer, so the curve is driven by hand in the tests and never waits for real time) |
| 2026-12-04T09:45:00Z | 008-dummy-services | stage-complete | test -> done (Stage 3 approved; 741 tests passing over 49 files, three clean runs of the api project; the new `dummy-services/scales` module at 98.59% statements and 98.03% branches; type check, lint and format clean) |
| 2026-12-04T09:45:00Z | 008-dummy-services | completed | All 3 stages done; stories 004 and 005 complete |
| 2026-12-04T09:45:00Z | 008-dummy-services | finding | The dummy's scales declare the same capacities and resolutions as the station's seed configuration, but the dummy may not import `src/api/src` (the ESLint boundary). The two sets of numbers are therefore duplicated on purpose, and `src/api/tests/scale-profile-consistency.test.ts` asserts they agree. That test folder is new: it needs an entry in `src/api/vitest.config.ts` and `src/api/tsconfig.json`. |
| 2026-12-04T09:00:00Z | 009-dummy-services | started | Stage 1: plan |
| 2026-12-04T09:20:00Z | 009-dummy-services | stage-complete | plan -> implement (plan approved) |
| 2026-12-04T09:55:00Z | 009-dummy-services | stage-complete | implement -> test (implementation committed; the dummy state grew a `devices` part holding the scanner and the printer, so the reset clears them too) |
| 2026-12-04T10:10:00Z | 009-dummy-services | stage-complete | test -> done (Stage 3 approved; 714 tests passing over four runs; the scanner module at 100% and the printer module at 97.5% statements, the whole dummy-services module at 96.36% statements and 95.45% branches; type check, lint and format clean; the scanner and the printer exercised against a live server on port 4100) |
| 2026-12-04T10:10:00Z | 009-dummy-services | completed | All 3 stages done; story 006 complete |
| 2026-12-04T10:15:00Z | 009-dummy-services | finding | The scanner delivers its scans through an ordered in-memory event store and never judges a code: the scan type comes from the trigger and the code is delivered as it was read, so an unknown code reaches the consumer, which handles it as unknown. The printer renders a posted ticket as deterministic plain text in the prototype's field order and answers with a `PRINTED` status; a ticket with a missing field is a 400. Both contracts are training contracts (UQ-9), and the printer's read-back endpoints are a proposed addition for bolt 010's simulator panel. |
