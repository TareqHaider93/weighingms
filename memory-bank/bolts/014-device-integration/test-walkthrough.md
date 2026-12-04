---
stage: test
bolt: 014-device-integration
created: 2026-12-04T13:50:00Z
---

## Test Report: device-integration (bolt 014: stability, unavailable detection and calibration status)

### Summary

- **Tests**: 1307/1307 passed, across 87 test files. 94 of them are new in this bolt, in 8 new files.
- **Coverage**: `src/api/src/scales` 99.40% statements / 96.15% branches; the whole workspace
  99.23% statements / 96.38% branches / 100% functions / 99.22% lines. The project's gate is 90% on
  all four measures and every measure passes. Each of the four new rule modules is at 100% on all
  four measures.
- **Checks**: type check clean, lint clean, format check clean, the whole suite green.
- **Bolt 013's tests were not touched.** The diff of `scale-client.test.ts`, `scale-routes.test.ts`,
  `scale-service.test.ts`, `weight-stream.test.ts` and the fake scale server against the branch
  point is empty, and they still pass.

### Test Files

- [x] `src/api/src/scales/reading-stability.test.ts` - the settling rule: a stable flag gives a
      stable reading, a false flag gives a settling one, **a missing flag gives a settling one**,
      and a flag that is present but is not a boolean is not treated as evidence of stability.
- [x] `src/api/src/scales/scale-availability.test.ts` - the two-second rule and its tracker, driven
      by a clock the test moves by hand: available while the device answers, unavailable at exactly
      2000 ms and **not** at 1999 ms, a failed call that does not refresh the clock, a scale that
      falls quiet from the start, a stable reading that brings the value back, a moving reading that
      does not, a reading that settles later, two scales that do not affect each other, a scale the
      station has never heard from, and the silence the station reports.
- [x] `src/api/src/scales/scale-calibration.test.ts` - the calibration rule: a future due date is in
      calibration, a past one is out, **a due date today is in calibration** right up to 23:59:59.999Z
      and goes out at midnight, a plain `YYYY-MM-DD` is read, a missing due date is in calibration, an
      unreadable one is in calibration, and the start of a UTC day is computed as the rule computes
      it.
- [x] `src/api/src/scales/confirmation-gate.test.ts` - the gate: everything in order may be
      confirmed, an ACCEPTABLE verdict passes, a settling reading is blocked, an unavailable scale is
      blocked, an out-of-calibration scale is blocked, an unacceptable weight is blocked, no context
      means no weight is judged, all four reasons are reported together, and the message names the
      scale.
- [x] `src/api/src/scales/scale-state-client.test.ts` - the adapter's widening against the fake
      scale server: the endpoint each new call asks for, the translation of the reading and of the
      status, a reading with no stable flag read as not stable, a stable flag that is not a boolean
      still refused, a fractional weight still refused, an answer of the wrong shape still refused,
      **the strict read left alone**, a status naming another scale refused, a status with no
      connection flag refused, a due date that is neither text nor nothing refused, and a device
      that answers 503 read as unavailable while a 500 stays an unusable answer.
- [x] `src/api/src/scales/scale-state-service.test.ts` - the station's side of the boundary: the
      status view, the calibration verdict, a scale due today still in calibration, the stability
      the station holds, the fallback to the scale list when the adapter has not been widened, the
      gate in each of its blocked states, the other scale still working while one is out of
      calibration, the attempt that writes the `CALIBRATION_BLOCK` record with its actor, its
      session and its detail, the attempts that write nothing, the refusal that stands without an
      audit service, the detail that carries no secret, and the whole of the availability rule as
      the service sees it.
- [x] `src/api/src/scales/scale-state-routes.test.ts` - the three new routes over HTTP with
      Supertest: the status body, a scale past its calibration date, the gate in each state, the
      gate that writes nothing when it is only asked, the attempt that refuses and records, the
      attempt that lets the weighing through, and the 401 without a signed-in operator.
- [x] `src/api/src/scales/weight-stream-state.test.ts` - the stream against the widened port: it
      prefers the tolerant read when the adapter offers one, falls back to the strict read when it
      does not, and **streams a device that sends no stable flag instead of failing the poll**.

### How the Two-Second and "Due Today" Boundaries Are Tested

Neither boundary is measured against a real clock, because a real clock proves only how fast one
machine is. Both rules take their time from the outside, so the test moves it by hand and asserts
the exact millisecond.

- The availability tracker takes a clock that reports milliseconds since the epoch, and the test
  advances it in explicit steps: 1999 ms is still available, 2000 ms is unavailable. The bound is
  asserted from **both** sides, so an off-by-one in either direction fails the test.
- The calibration rule takes the station's clock, and the test chooses the moment: 23:59:59.999Z on
  the due day is still in calibration, and 00:00:00.000Z the next day is not.
- The service's clock is the same kind of hand-driven clock, so the rule is tested twice: once on
  its own and once through the service that owns it.
- Nothing in this bolt sleeps, waits or polls the wall clock, so no test in it can be flaky.

### The Missing Stable Flag

This is the edge case the story names, and it is the one place where bolt 013's contract and this
bolt's rule had to meet without either breaking.

- Bolt 013's `getWeight` still refuses a reading with no stable flag, and its own test still says
  so. The strict read keeps its meaning: a device that does not report the flag has not answered
  in the contract that read expects.
- The tolerant read `getWeightState` is a **separate call**, and it reads the missing flag as
  `isStable: false`. The device is there and answering; it simply cannot say the weight has
  settled, and the honest answer is "settling", not "the device is broken".
- A flag that is present but is not a boolean is still refused in **both** reads. A device that
  answered "yes" has not said whether the weight has settled, and the station does not guess.
- The stream, the service and the gate are all tested with a device that sends no flag: the poll
  keeps going, the reading arrives, and the gate reports it as not stable.

### The Unavailable Rule's Edge Cases

The story's flapping case is not a special case in the code; it falls out of the rule, and the
tests pin both halves of it.

- **A scale that falls quiet.** The station learns of the silence on the observation, so a scale
  that nobody asks about is still a scale the station has lost.
- **A stable reading brings the value back.** The live value returns after the outage, which is
  what the story asks for.
- **A moving reading does not.** A reading that comes back while the weight is still moving leaves
  the scale unavailable. This is the flapping edge case, and it is the reason the recovery requires
  a stable reading rather than any reading.
- **A failed call does not refresh the clock.** The gap keeps growing across failures.
- **The two scales do not affect each other.** One scale's outage does not make the other
  unavailable.

### Acceptance Criteria Validation

- ✅ **A settling reading is reported as settling, and the gate says it may not be confirmed**: the
      stability rule's test, the gate's test, the service's test and the route's test.
- ✅ **A stable reading that is ACCEPTABLE makes the gate say it may be confirmed**: the gate's
      test and the route's test.
- ✅ **A reading whose stable flag is missing is treated as not stable, and the reading itself is
      not refused**: the adapter's test, the stream's test and the service's test.
- ✅ **A scale with no successful reading for 2 000 ms is unavailable, and not one millisecond
      earlier**: the tracker's test asserts both 1999 ms and 2000 ms.
- ✅ **A failed call does not refresh the 2-second clock**: the tracker's test.
- ✅ **The live value returns when a stable reading arrives after the outage**: the tracker's test
      and the service's test.
- ✅ **A reading that is still moving after the outage does not bring the live value back**: the
      tracker's test and the service's test.
- ✅ **A confirmation attempted during the outage is refused**: the service's test.
- ✅ **A scale past its calibration due date is reported out of calibration**: the rule's test, the
      service's test and the route's test.
- ✅ **A scale due today is still in calibration**: the rule's test.
- ✅ **A scale with no due date is in calibration**: the rule's test and the service's test.
- ✅ **A confirmation attempted on an out-of-calibration scale is blocked with a clear message and a
      `CALIBRATION_BLOCK` audit event**: the service's test and the route's test.
- ✅ **The other scale still works while one is out of calibration**: the service's test.
- ✅ **Bolt 013's tests pass untouched**: the diff against the branch point is empty and the whole
      suite is green.
- ✅ **Unit tests for each of the three rules and the gate; route tests with Supertest**: eight new
      test files, four of them rule-level and one of them Supertest over HTTP.
- ✅ **Type check, lint and format clean; the whole repository's tests still pass**: all four
      verification commands were run and all four pass.

### Issues Found

Two issues were found while the tests were being written, and both were fixed before this report.

1. **The availability rule lost the unavailable state too early.** The first version of the tracker
   refreshed its silence clock on *any* reading, so a reading that arrived while the weight was
   still moving reset the gap and brought a scale back that should have stayed unavailable. The rule
   now judges the silence that had built up **before** it takes the new reading into account, and
   only a **stable** reading clears the unavailable state. Two tests caught this: "keeps the scale
   unavailable while the readings are still moving" and "brings the scale back once the readings have
   settled".
2. **The tolerant read never tolerated anything.** `translateReadingState` delegated to the strict
   translation first, which threw on the missing flag before the tolerant path could be reached. It
   now reads the flag itself and builds the reading with `isStable: false` when the flag is absent,
   delegating to the strict translation only when the flag is present.

One typing issue was found by the type check and fixed: the service's clock dependency is typed as
a clock that can only tell the time, so the test helper now keeps its own handle on the
hand-driven clock rather than taking it from the widened dependency type.

### Notes

- **The audit event is asserted, not assumed.** The service's test checks the event's type, its
  actor, its session and its whole detail, and the route's test checks that the event is written
  over HTTP. The attempt that is blocked for another reason — a reading that is merely settling —
  writes nothing, and the test says so: a settling weight is the scale's ordinary state, and a
  record of each would bury the one a supervisor needs to see.
- **The refusal stands without the record.** The test that runs without an audit service shows that
  the confirmation is still refused: only the record is missing, never the refusal.
- **The detail carries no secret.** The test reads the written detail's keys and asserts that none
  of them looks like a PIN, a token or a password.
- **The gate's query writes nothing.** The route test asks for the gate and then asserts that the
  audit trail holds no `CALIBRATION_BLOCK` event, so the UI may ask as often as it likes.
- **The 401 is covered on all three routes**, because a gate that leaks the scale's health to an
  unsigned caller would be a hole.
- **No live run against the dummy was made for this bolt.** The dummy's scale endpoints exist and
  were used by bolt 013, but this bolt's rules are driven entirely by injected clocks, and the
  device's own `isCalibrationDue` flag is deliberately not translated into the station's terms — so
  a live run would exercise the dummy's behaviour rather than this bolt's. A reviewer who wants a
  live check should start the dummy and drive the three new routes against it.
- **The human checkpoint at the end of this stage is pending review.** This bolt was executed in a
  single autonomous run.
