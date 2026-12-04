---
stage: plan
bolt: 014-device-integration
created: 2026-12-04T00:00:00Z
---

## Implementation Plan: device-integration (bolt 014: stability, unavailable detection and calibration)

### Objective

The three stories of unit 006 that bolt 013 left open. The bolt gives the station the answers to
three questions the operator's screen asks about the selected scale:

1. **Has the reading settled?** (story 002, FR-16) — "settling" until the device says the weight has
   stopped moving.
2. **Is the scale still there?** (story 004, FR-38) — "Scale unavailable" within 2 seconds of the
   device going quiet, and the live value back when it returns.
3. **Is the scale still trustworthy?** (story 005, FR-13) — a scale past its calibration due date is
   reported out of calibration, and a confirmation on it is blocked with a `CALIBRATION_BLOCK` audit
   event.

The rule the whole bolt obeys: **the station never shows a number the device has not confirmed, and
never lets a weighing be confirmed on a scale it cannot trust.** A stale number, a moving number and
an uncalibrated scale all end with the confirmation unavailable.

Bolt 013 built the scale adapter. This bolt **widens** it: it adds methods beside `listScales`,
`getWeight` and `tare` and changes none of the three.

### Stories in Scope

- **002-reading-stability** (Should), FR-16: a settling reading shows "settling" and confirmation
  stays unavailable; a stable, ACCEPTABLE reading makes confirmation available.
- **004-scale-unavailable-detection** (Must), FR-38: a disconnected scale shows "Scale unavailable"
  after 2 seconds and the confirmation is unavailable; the live value returns when the scale
  reconnects; a confirmation sent during the outage is refused.
- **005-scale-calibration-status** (Should), FR-13: a scale past its due date is reported out of
  calibration, a confirmation on it is blocked with a clear message and a `CALIBRATION_BLOCK` audit
  event, and the other scale still works.

### The Three Rules

Each rule gets its own small module with its own test, and each is driven by an injected clock so
that the 2-second and "due today" boundaries are proved rather than slept through.

#### 1. The Stability Rule — `reading-stability.ts`

A reading is **stable** when the device says so and **settling** otherwise. A device that sends **no
stable flag at all** is treated as **not stable**: the flag is the only evidence of a settled
weight, and its absence is not evidence.

**How the missing flag is reconciled with bolt 013's strict translation.** Bolt 013's `getWeight`
refuses a reading whose `isStable` is missing (502 `SCALE_RESPONSE_INVALID`), and its test says so.
That test is **not** broken. Instead the port is widened with a second, purpose-built method:

- `getWeight(scaleId)` — unchanged. The strict read: the device must report the flag. Callers that
  need a device that speaks the full contract use it.
- `getWeightState(scaleId)` — **new**. The read the station uses for the settling rule: a missing
  flag is translated as `isStable: false`, and a flag that is present but not a boolean is still
  refused as an unusable answer.

The two are not the same call, so the strict one keeps its meaning. The reason for the tolerant one
is the story's own edge case and assumption A-5: "If a real device has no stable flag, this story is
dropped." A device without the flag must not be reported as *unavailable* — it is there, it simply
cannot say it has settled, and the honest answer is "settling".

#### 2. The Availability Rule — `scale-availability.ts`

**The rule.** A scale is **unavailable** when the station has had **no successful reading from it for
2 000 ms** (`SCALE_UNAVAILABLE_AFTER_MS`). A failed call does not refresh that clock; a successful
reading does.

**Why the time rule and not the device's own flag.** The dummy's scale status endpoint reports
`isConnected`, and a faulted scale answers with 503. Both are used — but as *reported facts*, not as
the trigger. The story says "**When 2 seconds pass**", so the station's guarantee to the operator is
a time bound: from the last good reading, at most two seconds may pass before the number is
replaced by "Scale unavailable". If the trigger were the device's own flag, the bound would be zero
and the story's wording would be meaningless. The device's `isConnected` is reported beside the
station's verdict so the operator's status strip can show both.

**Recovery, and the flapping edge case.** The edge case says: "Intermittent connection → Flaps are
shown as unavailable until stable readings return." So the unavailable state is **sticky**: once the
scale has been reported unavailable, it stays unavailable until a **successful and stable** reading
arrives. A reading that comes back while the weight is still moving does not bring the live value
back — the operator must not be handed a moving number after a dropout.

This gives one coherent state machine with two inputs:

- **A successful reading** refreshes the reference time. If the reading is **stable**, the scale
  becomes available again.
- **A failed call** leaves the reference time alone, so the gap keeps growing.

Two consequences fall out of the rule rather than being special-cased:

- A scale that is down for 2 seconds is unavailable, and the first stable reading after the outage
  brings the value back.
- A connection that flaps — the outage, then readings that are still moving — stays unavailable until
  the readings settle. That is the edge case, stated as a rule rather than as an exception.

**Where the clock lives.** The rule takes an injected clock (`now(): number`, milliseconds since the
epoch), the same pattern as the live weight stream's `StreamClock`. No rule in this bolt reads the
wall clock, so the 2-second boundary is asserted exactly, with no sleep anywhere.

**Who feeds the rule.** The station's side of the boundary — the scale service — owns the tracker.
It is fed by the service's own device calls and by the live stream's outcomes, which the stream route
hands to the service. The adapter still decides nothing: it translates and reports.

#### 3. The Calibration Rule — `scale-calibration.ts`

A scale is **out of calibration** when its calibration due date is **before today**. The due date is
a calendar day, so the comparison is between the **start of the due day** and the **start of today**,
both in UTC.

**"Due date today → Treated as in calibration until the day ends."** With the comparison above, a
scale due today compares equal and is therefore still in calibration; it goes out of calibration when
the day rolls over. The station's clock is injected, so "today" is a fact the test chooses.

A scale with **no due date**, or with a date the station cannot read, is **in calibration**: the
station must not block a scale on a fact it does not have. This matches the dummy's own rule, which
the dummy applies on its side of the boundary.

The station judges the date itself, against its own clock, rather than trusting the device's
`isCalibrationDue` flag. Two clocks in two processes would otherwise answer two different questions.

### The Confirmation Gate

The confirmation flow is unit 009's (bolt 020) and does not exist yet. This bolt therefore does not
build a weighing session; it exposes the rule as a **queryable gate**, which unit 009 will call.

The gate answers the **scale-side** question — "may this weighing be confirmed on this scale?" —
from three facts:

1. **The reading is stable** — otherwise it is still settling.
2. **The scale is available** — otherwise the number on the screen is stale.
3. **The scale is in calibration** — otherwise the number cannot be trusted.

The classification is the shared kernel's, not this bolt's: when the caller gives a weighing
context, the reading is classified by `classify` and an unacceptable verdict is reported as a fourth
reason. The session's own rules — a supervisor override, an abandonment — are unit 009's, and the
gate says so.

The gate is exposed in two forms, because they have different side effects:

- **A query** (`GET /scales/:scaleId/confirmation-gate`) — a pure evaluation. The UI may ask as
  often as it likes; nothing is written.
- **An attempt** (`POST /scales/:scaleId/confirmation-attempt`) — the operator pressed Confirm. The
  answer is the same gate, and when the scale is out of calibration a **`CALIBRATION_BLOCK` audit
  event** is written before the refusal is returned. The event is awaited: the audit service fails
  with 503 when it cannot write, and a block must not happen without its record.

The audit detail carries the scale id, the due date and the reason — no PIN, no token. The audit
service refuses a detail whose keys look like credentials, so the detail is deliberately plain.

### Deliverables

**`src/api/src/scales/reading-stability.ts`** (new) — the stability rule: a device that says the
weight has settled, or one that does not.

**`src/api/src/scales/scale-availability.ts`** (new) — the 2-second rule and its tracker, driven by an
injected clock.

**`src/api/src/scales/scale-calibration.ts`** (new) — the calibration rule: due today is still in
calibration.

**`src/api/src/scales/confirmation-gate.ts`** (new) — the gate: the reasons a confirmation is
unavailable and the message the operator reads.

**`src/api/src/scales/scale-types.ts`** (modified, additive) — `ScaleStatus`: what the device says
about a scale's health (`scaleId`, `isConnected`, `calibrationDueDate`).

**`src/api/src/scales/scale-port.ts`** (modified, additive) — two optional methods beside the three
that exist: `getWeightState` and `getScaleStatus`. `listScales`, `getWeight` and `tare` keep their
signatures and their meaning.

**`src/api/src/scales/scale-client.ts`** (modified, additive) — the two new calls, their translation,
and one more precise error: a device that answers **503** is `SCALE_UNAVAILABLE` (503), not an
unusable answer (502). A device that answers 500 is still `SCALE_RESPONSE_INVALID`, so bolt 013's
test is untouched.

**`src/api/src/scales/weight-stream.ts`** (modified, additive) — the stream prefers the tolerant read
when the adapter offers one, and falls back to `getWeight` when it does not. Bolt 013's fakes keep
working untouched.

**`src/api/src/scales/scale-service.ts`** (modified, additive) — the tracker, the status view, the
gate and the attempt; the observation of what the live stream saw.

**`src/api/src/scales/scale-routes.ts`** (modified, additive) — three new routes.

**`src/api/src/main.ts`** (modified) — the audit service and the clock are handed to the scale
service.

No new packages.

### The New Port Methods

Both are **optional** on `ScalePort`, which is what keeps bolt 013's own fakes — object literals
typed `ScalePort` in its tests — compiling and passing untouched.

- `getWeightState?(scaleId: string): Promise<ScaleReading>` — the latest reading with the stability
  flag resolved: a device that sends no flag is treated as not stable.
- `getScaleStatus?(scaleId: string): Promise<ScaleStatus>` — the scale's health, as the device
  reports it: whether it is plugged in and when it is due for calibration.

An adapter that has not been widened yet is still a valid `ScalePort`. The service then falls back:
the status view takes `isConnected` from the scale list, and a scale with no known due date is in
calibration — the station never blocks on a fact it does not have.

### The New Routes

- `GET /scales/:scaleId/status` — the station's view of the scale:
  `{ scaleId, isConnected, calibrationDueDate, isCalibrationDue, isAvailable, isStable }`.
  `isConnected` is what the **device** says; `isCalibrationDue` and `isAvailable` are the
  **station's** own verdicts. Both are reported so the status strip can show them side by side.
- `GET /scales/:scaleId/confirmation-gate` — the gate as a query:
  `{ scaleId, canConfirm, reasons, message }`.
- `POST /scales/:scaleId/confirmation-attempt` — the attempt. The same body, and the
  `CALIBRATION_BLOCK` audit event when the scale is out of calibration.

All three need a signed-in operator, like every other operator-facing route.

### Dependencies

- **013-device-integration** — the scale adapter this bolt widens. Required by the bolt's frontmatter
  and satisfied.
- **Unit 002 (the audit service)** — `CALIBRATION_BLOCK` is one of the four `AUDIT_EVENT_TYPES` and
  the service is used as it is. The event is written through it, never around it.
- **`@weighingms/shared`** — the kernel's `classify` and `WeightClassification`. The gate reuses
  them; this bolt writes no classification of its own.
- No new unit and no new package.

### Acceptance Criteria

- [ ] A settling reading is reported as settling, and the confirmation gate says it may not be
      confirmed
- [ ] A stable reading that is ACCEPTABLE makes the confirmation gate say it may be confirmed
- [ ] A reading whose stable flag is missing is treated as not stable, and the reading itself is not
      refused
- [ ] A scale with no successful reading for 2 000 ms is reported unavailable, and not one millisecond
      earlier
- [ ] A failed call does not refresh the 2-second clock
- [ ] The live value returns when a stable reading arrives after the outage
- [ ] A reading that is still moving after the outage does not bring the live value back
- [ ] A confirmation attempted during the outage is refused
- [ ] A scale past its calibration due date is reported out of calibration
- [ ] A scale due today is still in calibration
- [ ] A scale with no due date is in calibration
- [ ] A confirmation attempted on an out-of-calibration scale is blocked with a clear message and a
      `CALIBRATION_BLOCK` audit event
- [ ] The other scale still works while one is out of calibration
- [ ] Bolt 013's tests pass untouched
- [ ] Unit tests for each of the three rules and the gate; route tests with Supertest
- [ ] Type check, lint and format clean; the whole repository's tests still pass

### Technical Approach

- **Test-first.** Each rule is business logic and gets its test before its code. The 2-second and
  "due today" boundaries are asserted with an injected clock; nothing waits for real time.
- **The adapter never decides.** It translates and it reports. The rules live in the service and in
  the rule modules beside it.
- **The classifier is the kernel's.** The gate calls `classify`; this bolt writes no verdict of its
  own.
- **The port is widened additively, never repurposed.** The three methods bolt 013 wrote keep their
  signatures and their meaning. The two new ones are optional, so an older adapter is still a valid
  port.
- **No floating point.** Every quantity that crosses the boundary is whole milligrams.
- **The audit event is awaited.** The audit service fails with 503 when it cannot write, so a block
  never happens without its record.

### Commands That Need Your Approval

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A live run against the dummy scales**: asked at the time; no database or Docker is needed.

### Risks and Open Points

- **The 2-second rule is a station rule, not a device rule.** A real scale that reports
  `isConnected: false` would be reported unavailable only after the same 2 seconds, because the
  story's wording is a time bound. If the plant wants the device's flag to be authoritative, that
  is a one-line change in `scale-availability.ts` — recorded here so the choice is visible.
- **The stream now prefers the tolerant read.** That is a change to bolt 013's stream, and it is
  additive: the fallback keeps every bolt 013 test passing. A device with a missing flag used to
  make the stream fail with a 502; it now streams readings that are simply never stable.
- **The gate's classification reason is the session's business in the end.** The gate reports an
  unacceptable verdict when the caller gives a context, but the decision to accept an over- or
  under-weight is unit 009's.
- **The audit service is an optional dependency of the scale service.** The API always hands one in,
  so the event is always written in production; the optionality exists so bolt 013's own service
  tests keep compiling without it. A missing audit service refuses the confirmation anyway — only
  the record is missing, and the action that is refused is the confirmation itself.
- **The dummy's `isCalibrationDue` flag is not used.** The station judges the due date against its
  own clock. Two processes with two clocks would otherwise answer two different questions about the
  same scale.

### Out of Scope

The scanner events and the device status aggregate (stories 006 and 007, bolt 015), the weighing
session and its own confirmation rules (unit 009), the operator's screen (unit 011), averaging or
filtering of readings (story 002 says so explicitly), and alerting outside the UI (story 004 says so
explicitly).

### Checkpoint

The human checkpoint between stage 1 and stage 2 is **pending review**. This bolt was executed in a
single autonomous run, so the plan is presented for review and the implementation proceeded.
