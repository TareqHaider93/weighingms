---
stage: test
bolt: 015-device-integration
created: 2026-12-04T15:10:00Z
---

## Test Report: device-integration (bolt 015: the scanner adapter and the device status aggregate)

### Summary

- **Tests**: 1380/1380 passed, across 89 test files. **166 of them are new in this bolt, in 10 new
  files.**
- **Coverage**: `src/api/src/scanner` 94.63% statements / 87.50% branches; `src/api/src/devices`
  89.74% statements / 87.50% branches; the whole workspace 98.61% statements / 95.84% branches.
  The project's gate is 90% on all four measures.
- **Checks**: type check clean, lint clean, format check clean, the whole suite green.
- **Not covered**: the API process was not started against the running dummy services. The wire
  formats are covered against the fake device server, and the routes against a real socket, but the
  API's own configuration pointing at the dummy is not.

### Test Files

Ten new files, all colocated with the code they cover.

- [x] `src/api/src/scanner/scan-stream.test.ts` (28 tests) - the ordering rule, the unreadable-code
      rule and the failures: which scan is new, the four kinds of label, the scans the device has in
      the device's own order, two scans in quick succession, the scan that is already looked at, the
      scan that cannot be read, and the device that cannot be reached.
- [x] `src/api/src/scanner/scanner-client.test.ts` (23 tests) - the adapter against the fake device
      server: the endpoint it asks, the translation of every answer, the refusal of an answer that
      cannot be used, the unavailable device, and the difference between "the scanner says it is
      down" and "the scanner cannot be reached".
- [x] `src/api/src/scanner/scanner-service.test.ts` (20 tests) - the fan-out: the queue for the
      caller that polls, the watchers, the fact that neither takes the scan away from the other, the
      device that cannot be reached, the last scan, the read right now, and the stop.
- [x] `src/api/src/scanner/scanner-routes.test.ts` (15 tests) - the three routes over HTTP with
      Supertest, and the live stream read over a real socket with Node's own `http.request`.
- [x] `src/api/src/devices/device-status-service.test.ts` (43 tests) - the five indicators, the
      three states, the thing that says it is down, the thing the station cannot reach, the
      five-second bound and the staleness rule on its own.
- [x] `src/api/src/devices/device-status-routes.test.ts` (8 tests) - the strip in one read, and the
      route that is not mounted when the service is not given.
- [x] `src/api/src/devices/testing/fake-device-server.test.ts` (9 tests) - the double itself: the
      body, the raw text, the status, the handler that is replaced for the later requests, the
      record of the requests that came in, and the wire formats it serves.
- [x] `src/api/src/scales/scale-status-client.test.ts` (10 tests) - the widened scale port's new
      call: the endpoint, the translation, the answer that names another scale, and the calibration
      date that is absent.
- [x] `src/api/src/printer/printer-availability-client.test.ts` (5 tests) - the widened printer
      port's new call, and the difference between "down" and "unreachable".
- [x] `src/api/src/orgatex/orgatex-link-client.test.ts` (5 tests) - the link check: the call it
      makes, the moment it answers with, and the fact that the three read methods are untouched.

### How the Five-Second Bound Is Tested

The bound is not measured against a real clock, because a real clock proves only how fast one
machine is. The service takes its clock and its timer from the outside, so the test drives both by
hand and asserts the budget of the rule.

- `StatusClock` is a clock the test moves. `StatusTimer` is a timer the test ticks. Nothing waits,
  nothing sleeps, and the test cannot be flaky.
- **Just inside the bound.** The clock is moved forward by one millisecond less than the bound and
  the indicator is still `READY`.
- **Just outside it.** The clock is moved forward by one millisecond more and the indicator is
  `UNKNOWN`.
- **A slow endpoint.** The same case is asserted from the story's own words: the indicator is
  `UNKNOWN`, and it is never `READY`.
- **A device that answers again.** After the state has aged out, the next refresh makes it `READY`
  once more.
- The staleness rule is also tested on its own, in `stateAt`, so the rule is a statement about the
  design and not about the service that happens to call it.

**Two bounds are kept apart, and both are tested.** The *detection* bound — a device that says it
is down is noticed within one refresh interval, so well inside the story's five seconds — is
asserted by the refresh interval being shorter than the bound. The *staleness* bound — a state
older than five seconds becomes `UNKNOWN` — is the one above.

### The Ordering Rule

The rule the story asks for has one home, `isNewScan` in `scan-stream.ts`, and it is tested from
both sides: a scan the station has looked at is dropped, a scan it has not looked at is taken. The
stream test then proves it end to end: the device's list is walked in the device's order, two scans
in quick succession come out in the order the device delivered them, and a scan that is already
looked at is not delivered again.

### The Unreadable-Code Rule

The rule is a **shape check**, never a lookup, and the tests say so: a scan of an unknown kind is
refused, a scan with a blank or missing code is refused, and a code that refers to nothing the
station knows is delivered unchanged. The failure carries the reason the operator can act on, and it
is reported **once** — the scan is not retried for ever, and the failure does not come back on the
next read.

### The Fan-Out

The rule that a poller and a watcher never take the same scan away from each other is tested from
both sides: after a scan has been pushed to a watcher, the polling route still answers with it; and
after the polling route has taken it, the watcher still saw it.

### Acceptance Criteria Validation

**Story 006 — scanner events (FR-39)**

- ✅ **A scan of each of the four types arrives with its type and its code**: the stream test reads
  a scan of each of `BATCH_CARD`, `DYESTUFF_BARCODE`, `OPERATOR_BADGE` and `CONTAINER_TAG`, and the
  route test answers with all four in one response.
- ✅ **An unknown or unreadable code is reported as an error and nothing else changes**: the scan
  that cannot be read is reported as a failure with `SCAN_CODE_UNKNOWN`, it is not among the scans,
  and the good scans around it are still delivered.
- ✅ **Two scans in quick succession are delivered in the order the device delivered them**: proved
  in the stream test and again in the route test.

**Story 007 — device status aggregate (FR-40)**

- ✅ **The strip carries exactly five indicators**: both scales, the scanner, the printer and the
  OrgaTEX link, in that order and with the mockup's labels.
- ✅ **When all devices work, all five show ready and the OrgaTEX link time is shown**: proved in
  the service test and in the route test.
- ✅ **A dummy made unavailable has its indicator changed within five seconds**: the device is asked
  every second, so a device that says it is down is `UNAVAILABLE` within about a second — well
  inside the bound — and the refresh interval is asserted to be shorter than the bound.
- ✅ **A status endpoint that is slow is shown as unknown, never as ready**: proved by the
  deterministic clock above, and separately by the test that a device the station cannot reach is
  `UNKNOWN` while the other four are `READY`.
- ✅ **The read never calls a device**: the route test reads the strip without any refresh having
  happened, and the service answers from the states it holds.

### Issues Found

The tests found three real defects in the implementation, all of which are fixed and covered:

- **The station would have delivered the same scan over and over.** The stream kept only the *last*
  id it had read, but the device hands back the whole list on every read. So on the second read,
  every scan before the last would have been delivered again. The station now keeps the ids of the
  scans it has looked at, not only the last one.
- **A scan the station could not read would have been reported for ever.** Because the refused scan
  was never counted as read, the next read tried it again and reported the same failure again — the
  operator would have seen "the scan could not be read" every quarter of a second, for ever. The
  station now remembers the scans it has *looked at*, whether it read them or not, so a failure is
  reported once and the scan is not retried.
- **The failure carried a reason the operator could not act on.** The failure's reason was the
  typed error's own message ("The scan could not be read"), and the detailed reason ("the scan kind
  PALLET_LABEL is not one the station knows") was left behind in the error's details. The failure now
  carries the detailed reason, so the operator is told *what* was wrong with the scan.

### Notes

- The new tests are written against the fake device server, which follows the pattern the fake scale
  server and the fake printer server already used. The double has its own test file, so a fault in
  the double cannot be mistaken for a fault in the adapter.
- The scanner's and the status service's clocks and timers are injected, so the five-second bound
  and the poll interval are statements about the design and not about the speed of the machine that
  ran the suite.
- The route tests open a real socket against the app for the event stream, so the wire format of the
  stream is covered the way a browser would see it.
- The widened ports kept every existing test green. `ScalePort`, `PrinterPort` and `OrgatexPort`
  gained a method each **beside** the ones they already had, and the existing fakes were given the
  new methods without any of their existing behaviour changing — which is the point of widening a
  port additively rather than repurposing it.
- Bolt 007's dummy scanner and scale tests, bolt 011's adapter tests, bolt 013's scale tests, bolt
  016's printer tests and bolt 017's queue tests pass untouched.
- The API process was not started against the running dummy services. The route tests open a real
  socket against the app, so the wire format of the stream and the strip are covered; what is not
  covered is the API's own configuration pointing at the dummy. That is worth one run before the UI
  bolts build on it.
- `device-types.ts` sits at 66.66% statements because `isDeviceId` is not called anywhere yet. It is
  the vocabulary guard for a later bolt that reads a device id from outside; it is exported and
  documented for that reason.

### Checkpoint

The human checkpoint after stage 3 is **pending review**. This bolt was executed in a single
autonomous run, so the tests and this report are presented for review.
