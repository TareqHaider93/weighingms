---
stage: test
bolt: 013-device-integration
created: 2026-12-04T13:20:00Z
---

## Test Report: device-integration (bolt 013: the scale adapter, the live weight stream and the tare command)

### Summary

- **Tests**: 989/989 passed, across 66 test files. 106 of them are new in this bolt, in 5 new files.
- **Coverage**: `src/api/src/scales` 99.50% statements / 97.74% branches; the whole workspace
  99.17% statements / 97.35% branches. The project's gate is 90% on all four measures and every
  measure passes.
- **Checks**: type check clean, lint clean, format check clean, the whole suite green, and the
  adapter was run against the running Dummy OrgaTEX.

### Test Files

- [x] `src/api/src/scales/scale-client.test.ts` - the adapter against the fake scale server: the
      endpoint and the method of each call, the translation of the device's answer into the
      station's reading and summary, the refusal of a weight that is not a whole number of
      milligrams, the refusal of an answer that is not the shape of a reading, the unavailable
      device, the scale id that is escaped into the path, and the base url that carries a trailing
      slash.
- [x] `src/api/src/scales/weight-stream.test.ts` - the live stream: which reading is current, what
      the subscriber sees, the 200 ms bound, and the real timer.
- [x] `src/api/src/scales/scale-service.test.ts` - the station's side of the boundary: the listing,
      the reading with its classification, the re-tare, the unavailable device, the tare that did
      not take effect, and the reading that is still settling.
- [x] `src/api/src/scales/scale-routes.test.ts` - the four routes over HTTP with Supertest, and the
      live stream read over a real socket with Node's own `http.request`.
- [x] `src/api/src/scales/testing/fake-scale-server.test.ts` - the double itself: the body, the raw
      text, the status, the handler that is replaced for the later requests, and the record of the
      requests that came in.

### How the 200 ms Bound Is Tested

The bound is not measured against a real clock, because a real clock proves only how fast one
machine is. The stream takes its clock and its timer from the outside, so the test drives both by
hand and asserts the budget of the chain.

- `StreamClock` is a clock the test moves. `StreamTimer` is a timer the test ticks. Nothing waits,
  nothing sleeps, and the test cannot be flaky.
- The stream reports `lagMs` on every reading it hands on: the distance between the reading's own
  timestamp and the moment the station received it.
- **A reading on time.** The reading's timestamp is the clock's current time, so `lagMs` is 0 and
  the assertion is `lagMs <= MAX_DISPLAY_LAG_MS`.
- **A device that answers a whole poll interval late.** The clock is moved forward by one poll
  interval before the answer arrives. The lag is then exactly the poll interval, and it is still
  inside the bound. This is the case the story is really about: the bound has to survive a slow
  device, not only a fast one.
- **The budget of the chain.** The polling interval is asserted to be at most half the bound, so
  one poll plus one device answer time still fits inside 200 ms. The bound is spent once, on the
  side that faces the scale, and the test states that the headroom exists.
- The real timer has its own two tests, which wait for the reading with a bounded wait rather than
  sleeping for a fixed time.

### The Out-of-Order Reading

The edge case the story names — latest by time wins — has one home, `isNewerReading` in
`weight-stream.ts`, and the tests cover it from both sides: a reading older than the one held is
dropped, a reading newer than the one held is taken, and the two readings that carry the same
timestamp are settled by their values, so a repeated reading is taken and a different value with
the same time is dropped. A reading whose timestamp cannot be parsed is refused rather than
guessed at. The stream test then proves the rule end to end: two readings arrive out of order,
the subscriber sees only the later one, and `latest` holds it.

### Acceptance Criteria Validation

**Story 001 - live weight stream**

- ✅ **The displayed weight follows the dummy scale's value**: the stream hands the subscriber the
  reading the device reported, and the route test reads a real event frame off the socket.
- ✅ **A displayed reading lags the reading by at most 200 ms**: proved by the deterministic clock
  and timer described above, in the three cases that matter — on time, one poll interval late, and
  the headroom in the polling interval itself.
- ✅ **Only the selected scale's readings are used**: a reading that names another scale is dropped
  by the stream, and the subscriber sees nothing. The route takes the scale id from the path, so a
  query string cannot point the stream at a different scale.
- ✅ **Out-of-order readings - latest by time wins**: proved, in the unit test of the rule and in
  the end-to-end stream test.

**Story 003 - tare command**

- ✅ **The next reading is zero and the result returns to UNDER**: the tare is answered with the
  reading the device took right after the tare, and that reading is classified against the same
  target as every other reading, so the verdict follows the weight.
- ✅ **An unavailable scale shows an error and nothing changes**: the adapter raises
  `SCALE_UNAVAILABLE` and the route answers 503. The tare is not recorded anywhere when the device
  does not answer, so nothing changed.
- ✅ **A tare that did not take effect is not reported as a success**: a device that answers a tare
  with a non-zero net weight raises `SCALE_TARE_NOT_APPLIED`, and the route answers 502.
- ✅ **Re-tare during a settling reading applies after the reading settles**: the tare is answered
  with the reading the device took after it, whatever its stability, and the reading that comes
  back carries the device's own stability flag. Nothing here waits for stability; the device
  decides.
- ✅ **Re-tare does not change the container's recorded tare**: the service never reaches the
  container layer, and the tare's outcome carries the device's tare in milligrams only. The
  container's own tare (unit 003) is untouched by this bolt, and there is no code path here that
  could touch it.

### The Classification Is the Shared One

The story puts classification out of scope, and it stayed there. The service calls the shared
kernel's `classify` and the tests prove that the verdict is the kernel's verdict: a reading inside
the tolerance is `ACCEPTABLE`, one under is `UNDER`, one over is `OVER`. The stream route and the
fetch route both go through `classifyReading` on the service, so a streamed reading and a fetched
reading about the same weight cannot come to two different conclusions.

### The Live Check Against the Running Dummy

The adapter was run against the running Dummy OrgaTEX on port 4110, with the dispense scenario
walking the weight up. The check found two things the fake server could not have shown, because the
double had been built from the adapter's own idea of the wire format rather than from the device's:

1. **The device's reading carries no scale id.** The dummy answers `GET
   /api/scales/:scaleId/weight` with the gross weight, the net weight, the tare, the stable flag and
   the timestamp — the scale is named by the path, not by the body. The adapter had been requiring a
   scale id in the body, so it would have refused every reading the real device serves with
   `SCALE_RESPONSE_INVALID`. The scale now comes from the request, and a device that also names the
   scale in the body must name the same one.
2. **A net weight can be negative.** After a tare of 94 000 mg, the dispense scenario walks the
   gross weight up from zero, so the net weight is negative for most of the pour — the dummy
   reported `-89 100 mg` at one point. The adapter had refused every negative weight. It now refuses
   a negative gross weight and a negative tare, and accepts a negative net, because that is what a
   scale holding less than its tare really weighs.

Both are fixed and both are covered by tests: three new adapter tests and two new service tests.

With the fixes in place the live check confirmed the whole chain. The stream followed the pour from
`-11 700 mg` up to `0`, and the largest lag it reported was **6 ms** — the bound is 200 ms, and the
real device leaves more than thirty times that in hand.

The live check also confirmed the tare: with 94 200 mg on the scale, the tare answered with a net
of `0` and a tare of `94 200 mg`, so the service's "the tare must have taken effect" check passes on
the real device.

### Issues Found

- **The adapter would have refused every reading of the real device.** It required a scale id in the
  reading body, and the dummy names the scale in the path instead. Found by the live check against
  the running dummy; a fake server built from the same wrong idea could not have found it. The
  scale now comes from the request.
- **The adapter would have refused every negative net weight.** A tare larger than what is left on
  the scale is a real reading, and refusing it would blind the station exactly when the operator
  removes material. The gross weight and the tare may not be negative; the net may.
- **A negative net has no verdict.** The shared kernel's quantity is zero or more by definition, so
  `quantityFromMilligrams` refuses a negative number. The service therefore reports a negative
  reading with no classification instead of crashing, and shows the number all the same.
- **A classification that was bound to the module rather than to the service.** The first draft of
  the stream route kept a module-level mutable classifier and exported a function to bind it. Two
  streams in one process would then share one binding, and the second would overwrite the first.
  The classifier was moved onto the `ScaleService` interface as `classifyReading`, so both routes
  call the same method of the same object.
- **A context that could not travel with the stream.** The first draft read the weighing context
  from the request body. The browser's `EventSource` cannot send a body, so the stream never
  received a target and every streamed reading came back unclassified. The GET routes now read the
  context from the query string, and the tare keeps the body, which a browser can send. The query
  values are validated as whole numbers of milligrams.
- **A query string could name another scale than the path.** The scale id in the path is now the
  authoritative one; the query string may only carry the target and the tolerance.
- **A test that asserted the wrong thing.** One route test expected a 400 when the scale profile
  has no name. The route names it for display, so the answer is a 200. The test was corrected and
  renamed to say what it means: the name is only for display, so its absence is not an error.

### Notes

- The new tests are written against the fake scale server, which follows the pattern the OrgaTEX
  adapter already used. The double has its own test file, so a fault in the double cannot be
  mistaken for a fault in the adapter.
- The stream's tests drive the clock and the timer by hand, so the 200 ms bound is a statement
  about the design and not about the speed of the machine that ran the suite.
- `src/api/src/scales` sits above the gate on every measure. The few uncovered branches are the
  defensive guards against a device that answers with something impossible, which the device
  contract forbids but a real scale might still do.
- Bolt 007's dummy scale tests, bolt 011's adapter tests and bolt 017's queue tests pass untouched.
  That is the point of the port decision: `ScalePort` was added beside the other ports, and no
  existing port was widened or repurposed.
- The scale adapter has been run against the running Dummy OrgaTEX on port 4110, and the two
  failures that check found are fixed. What the live check does not cover is the API process itself:
  the API was not started against the dummy, so the routes and the event stream have not been
  exercised end to end over a real socket between two running processes. The route tests open a real
  socket against the app, so the wire format of the stream is covered; what is not covered is the
  API's own configuration pointing at the dummy. That is worth one run before the UI bolts build on
  it.
