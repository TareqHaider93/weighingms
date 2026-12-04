---
stage: implement
bolt: 014-device-integration
created: 2026-12-04T13:45:00Z
---

## Implementation Walkthrough: device-integration (bolt 014: stability, unavailable detection and calibration)

### Summary

The three questions the operator's screen asks about the selected scale now have answers: has the
reading settled, is the scale still there, and is the scale still trustworthy. Each answer is a
rule of its own in its own small module, and each rule reads the time from an injected clock, so
the two-second boundary and the "due today" boundary are asserted exactly rather than slept
through. The rules are exposed as a **queryable confirmation gate** — the scale-side answer to
"may this weighing be confirmed?" — which unit 009 will call when the weighing session is built;
the session itself is not built here.

### Structure Overview

The bolt keeps bolt 013's boundary, and widens it without moving it. `scale-client.ts` remains the
only module that knows the device's wire format; it gained two calls, two translations and one more
precise error, and it decides nothing. `scale-port.ts` gained two **optional** methods beside the
three that exist, so an adapter that has not been widened yet is still a valid port.

The rules live in four new modules beside the adapter: `reading-stability.ts` (the settling rule),
`scale-availability.ts` (the two-second rule and its tracker), `scale-calibration.ts` (the due-date
rule) and `confirmation-gate.ts` (the reasons a confirmation is unavailable and the message the
operator reads). `scale-service.ts` is where they meet: it owns the tracker, fetches the scale's
status, reads the reading the live stream holds and answers the gate. `scale-routes.ts` is the
edge — it turns the browser's requests into calls on the service, and the live stream's readings
and failures into the tracker's observations.

`main.ts` hands the scale service the audit service and the clock, so the `CALIBRATION_BLOCK`
record is always written in production and the rules always read the same clock the rest of the
station reads.

### Completed Work

- [x] `src/api/src/scales/reading-stability.ts` - the settling rule: a reading is stable when the
      device says so and settling otherwise, including when the device says nothing at all.
- [x] `src/api/src/scales/scale-availability.ts` - the two-second rule and the tracker that keeps
      it: the time bound, the sticky recovery and the silence that a failed call does not refresh.
- [x] `src/api/src/scales/scale-calibration.ts` - the calibration rule: a scale due today is still
      in calibration, and a scale with no readable due date is in calibration.
- [x] `src/api/src/scales/confirmation-gate.ts` - the gate: the four reasons a confirmation is
      unavailable, the operator-facing message for each, and the verdict.
- [x] `src/api/src/scales/scale-types.ts` - the scale's health as the device reports it: whether it
      is connected and when it is due for calibration. Added beside the existing types.
- [x] `src/api/src/scales/scale-port.ts` - the port widened with two optional calls: the tolerant
      weight read and the scale's status. The three calls bolt 013 wrote are untouched.
- [x] `src/api/src/scales/scale-client.ts` - the two new calls and their translations, plus the
      distinction between a device that says it is unavailable and a device that answered
      unusably.
- [x] `src/api/src/scales/weight-stream.ts` - the stream prefers the tolerant read when the adapter
      offers one and falls back to the strict read when it does not.
- [x] `src/api/src/scales/scale-service.ts` - the tracker, the scale's status view, the gate, the
      confirmation attempt and the observation of what the live stream saw.
- [x] `src/api/src/scales/scale-routes.ts` - the three new routes, and the stream route now reports
      each reading and each failure to the service.
- [x] `src/api/src/main.ts` - the audit service and the clock are handed to the scale service.

### Key Decisions

- **The port was widened with a second read, not by relaxing the first.** Bolt 013's strict
  translation refuses a reading whose stable flag is missing, and its test says so; that test is
  not broken. The tolerant behaviour the story asks for lives in a new, purpose-built call beside
  it, so the strict call keeps its meaning and the station's polling can use the tolerant one. A
  device that sends no flag is there and answering — it simply cannot say the weight has settled —
  so the honest answer is "settling", not "the device is broken".
- **The unavailable rule is a time bound, not the device's own flag.** The story says "when 2
  seconds pass", so the station's guarantee to the operator is a bound on how long a stale number
  may sit on the screen. The device's own connection flag is reported beside the station's verdict,
  not used as the trigger, because a trigger that fires instantly would make the story's wording
  meaningless.
- **The unavailable state is sticky.** A scale that has fallen quiet stays unavailable until a
  **stable** reading arrives. This is the story's flapping edge case stated as a rule rather than
  as a special case: after a dropout the operator must not be handed a number that is still moving.
- **The silence is judged on the observation, not only on the question.** The transition into
  unavailable is made when the station hears of the silence, so a station that nobody asks about is
  still a station that has lost its scale, and the next thing it learns finds the scale already
  waiting for stability.
- **Calibration is judged against the station's own clock.** The device's own "due" flag is
  deliberately not translated into the station's terms: two processes with two clocks would
  otherwise answer two different questions about the same scale. A due date is a calendar day, so
  the comparison is between the start of the due day and the start of today, both in UTC.
- **The station never blocks on a fact it does not have.** A scale with no due date, or with a date
  the station cannot read, is in calibration. The same rule governs the status view: an adapter that
  has not been widened still produces a status, with the connection taken from the scale list.
- **The confirmation flow was not built; the gate was.** The session and its own rules belong to
  unit 009. This bolt answers the scale-side question only — is the reading settled, is the scale
  there, is the scale in calibration — and adds the kernel's own verdict when the caller supplies a
  weighing context, so the gate never writes a classification of its own.
- **The gate comes in two forms because they have different side effects.** The query is a pure
  evaluation and writes nothing. The attempt is the operator pressing Confirm: the same gate, and
  a `CALIBRATION_BLOCK` audit event when calibration is what blocks it. The event is awaited before
  the refusal is returned, because the audit service fails with 503 when it cannot write and a
  block must not happen without its record.
- **Only a calibration block is recorded.** A settling reading and an unavailable scale are the
  scale's ordinary states, not exceptional actions; a record of each would bury the one event a
  supervisor needs to see. The audit detail carries the scale id, the due date and the reason — no
  PIN, no token.
- **A 503 from the device is "unavailable", not "unusable".** The dummy's fault injection answers
  503 when a scale is disconnected, and the station's fail-safe rule needs to tell that apart from a
  broken answer. A 500 is still an unusable answer, so bolt 013's test keeps its meaning.
- **The scale's own connection flag is reported, never acted on.** The status view returns both the
  device's report and the station's verdict side by side, so the operator's status strip can show
  what the device says and what the station concluded.

### Deviations from Plan

- **The plan said the two new port calls would be optional; they are, and the adapter's port type
  is stricter.** The port keeps them optional so that bolt 013's fakes — object literals typed
  `ScalePort` in its tests — still compile untouched. The HTTP adapter's own port type requires
  both, because the adapter always offers them.
- **The plan did not name the route response bodies.** They are the ones the plan's "New Routes"
  section described: the status view, the gate and the attempt all return the gate's shape for the
  two gate routes, and the status view returns its own six fields. A later bolt that drives the UI
  must match these.
- **The plan did not say where the audit event's actor comes from.** The attempt route takes it from
  the signed-in operator, so the record names the person who pressed Confirm and the session they
  pressed it in.
- **The plan did not name the stream route's new obligations.** The stream now reports each reading
  and each failure to the service, which is how the availability rule learns what the live stream
  saw. Without this the rule would only know about the service's own polls.

### Dependencies Added

None. The rules use the platform's clock through injection; the audit event uses the audit service
that unit 002 already provides. No package was installed.

### Developer Notes

- **The port's two new members are optional on purpose.** A later bolt that widens the port again
  must add beside them, not change them, or bolt 013's tests stop compiling.
- **The availability tracker is owned by the scale service**, not by the adapter and not by the
  stream. The adapter translates and reports; the stream sees; the service judges and remembers.
- **The tracker's clock reads milliseconds, the service's clock reads a date.** The service wraps
  the one the API already had. A later bolt that needs a second timing rule should follow the same
  shape: a small rule module with an injected clock and its own test file.
- **The gate's reasons are a closed list.** `READING_NOT_STABLE`, `SCALE_UNAVAILABLE`,
  `SCALE_OUT_OF_CALIBRATION` and `READING_NOT_ACCEPTABLE`. Unit 009's session may add reasons of
  its own (a supervisor override, an abandonment), but it should widen this list rather than
  replace it.
- **The status view separates the device's report from the station's verdict** on purpose:
  `isConnected` is the device's answer, `isCalibrationDue` and `isAvailable` are the station's.
  Bolts 018, 019, 020, 022, 028, 029 and 031 must not conflate them.
- **The attempt route refuses rather than throws.** A blocked confirmation is a 200 with
  `canConfirm: false` and the reasons, because a refusal is an answer the operator's screen has to
  show, not a failure of the request.
- **No rule in this bolt reads the wall clock**, so the whole bolt is testable without waiting for
  real time. That is the pattern a later timing rule should follow.
