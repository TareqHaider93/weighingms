---
stage: plan
bolt: 013-device-integration
created: 2026-12-04T13:20:00Z
---

## Implementation Plan: device-integration (bolt 013: the scale adapter)

### Objective

The scale side of unit 006, stories 001 and 003. The bolt gives the WeighingMS station a way to
**read a live weight from the selected scale** and to **re-tare it**.

The rule the whole bolt obeys: **the station never shows a weight the scale did not report.** Every
number the browser sees came from a reading the adapter actually fetched, in milligrams, translated
from the device's wire format and nothing else.

Workbook Step 21 (connect the scale API) lands here.

### Stories in Scope

- **001-live-weight-stream** (Must), FR-15 and NFR-01: the displayed weight follows the dummy
  scale's value; a displayed reading lags the reading by at most 200 ms; only the selected scale's
  readings are used.
- **003-tare-command** (Must), FR-18: after Re-tare the next reading is zero and the weighing result
  returns to UNDER; when the scale is unavailable the Re-tare shows an error and nothing changes.

### The Transport Decision

The story leaves it open: "Transport (polling, server-sent events, WebSocket) is chosen in the design
stage." This bolt chooses **server-sent events (SSE)**, and the reasoning is below.

**The three candidates against the three constraints.**

1. **Polling from the browser.** The browser asks the API for the weight every *P* ms; the API asks
   the dummy for the weight every *P* ms. The lag is therefore **two** poll intervals plus two round
   trips, and the second one is outside the station's control. To keep the total under 200 ms with
   two hops, each hop would have to poll at roughly 80 ms — 12.5 requests per second from *every*
   open tab, against a device that already answers 29 readings a second. The bound is met only by
   spending more traffic than the device produces.

2. **WebSocket.** It works, but it is a two-way channel and the live weight is one-way. It would also
   mean a new runtime dependency (`ws`) and a hand-rolled protocol in a project whose whole point is
   that the adapters speak HTTP to the outside systems.

3. **Server-sent events.** The API holds one long-lived `GET` per open weighing screen, and pushes a
   reading as soon as it has one.

**Why SSE wins on the 200 ms bound.** The chain is: the adapter polls the device at the device's own
cadence (**34 ms**, the dummy's `SCENARIO_INTERVAL_MS`), and each reading is pushed to the browser the
moment it arrives. The lag is therefore *one* poll interval plus one local push — never two hops of
polling. The station's own budget is spent once, on the side that faces the device.

**Why SSE wins on NFR-01.** The bound is a *worst-case* bound, and SSE's worst case is bounded by
construction: the adapter asks the device every `pollIntervalMs` and pushes synchronously after each
answer. A slow device slows the stream down; it cannot make the station *buffer* readings and deliver
them late.

**Why SSE wins on the existing stack.** It is plain HTTP. It needs no new package, no upgrade to the
Express runtime, and no second protocol beside the one every other boundary already uses. It is
one-way, which is exactly the shape of the problem. The browser's `EventSource` reconnects on its
own, which is the failure mode that matters for a station whose network hiccups.

**What SSE costs, stated plainly.** The connection is held open, so a station running the UI for days
holds one socket per open screen. That is acceptable for a single-operator terminal (the unit brief
says one on-site station), and it is recorded here as a known cost rather than hidden.

**The transport decision is bounded to this bolt.** The port the business code codes against is
transport-free: it says "the latest reading for this scale", not "an event stream". When the real
scale's protocol is known, only the adapter changes (NFR-12).

### Deliverables

**`src/api/src/scales/scale-port.ts`** (new)

The **port**. It speaks business terms only — no wire format, no units, no status codes:

- `getWeight(scaleId)` — the latest reading of one scale.
- `tare(scaleId)` — asks the scale to zero itself and answers with the reading it took.

**`src/api/src/scales/scale-types.ts`** (new)

The adapter's business types, in the station's own terms:

- `ScaleReading` — `scaleId`, `grossMg`, `netMg`, `tareMg`, `isStable`, `readAt`. Every weight is
  whole milligrams and every field names its unit.
- `ScaleSummary` — the scale as a list row: `scaleId`, `name`, `capacityMg`, `resolutionMg`,
  `displayDecimals`, `isConnected`.
- `ScaleTareResult` — what a tare produced: the reading taken right after the tare.

**`src/api/src/scales/scale-errors.ts`** (new)

The adapter's typed failures, in the shape bolt 012 established for OrgaTEX:

- `SCALE_UNAVAILABLE` (503) — the device could not be reached, or did not answer in time.
- `SCALE_RESPONSE_INVALID` (502) — the device answered, but the answer could not be used.

**`src/api/src/scales/scale-client.ts`** (new)

The **adapter**. The only module that knows the dummy's scale endpoints exist. It speaks
`GET /api/scales`, `GET /api/scales/:scaleId/weight`, `POST /api/scales/:scaleId/tare`, translates
the answers, and never decides anything.

**`src/api/src/scales/weight-stream.ts`** (new)

The **live weight stream**. It polls the adapter, keeps the latest reading, and refuses to go
backwards in time. The out-of-order rule from the story lives here.

**`src/api/src/scales/scale-service.ts`** (new)

The station's rules: the latest reading of the selected scale, and the **tare command** — including
the classification of the reading after the tare, using the shared kernel.

**`src/api/src/scales/scale-routes.ts`** (new)

The routes the UI drives.

**`src/api/src/scales/testing/fake-scale-server.ts`** (new)

The test double for the device side, modelled on `testing/fake-orgatex-server.ts`: a real HTTP
server on an ephemeral port that answers whatever the test hands it.

**`src/api/src/config/config.ts`** (modified)

`SCALE_BASE_URL` is read alongside `ORGTEX_BASE_URL`, so the device side can point somewhere other
than the dummy's default address when a real scale replaces it.

**`src/api/src/app.ts`, `src/api/src/main.ts`** (modified)

The scale routes are mounted when the scale service is given, and `main.ts` builds the adapter and
the service.

No new packages.

### The New Routes

- `GET /scales/:scaleId/stream` — the live weight stream. Server-sent events. Each event carries
  one reading: `{ scaleId, grossMg, netMg, tareMg, isStable, readAt, classification }`.
- `GET /scales/:scaleId/weight` — the latest reading, for a caller that wants one value rather than
  a stream. Same body as one stream event.
- `POST /scales/:scaleId/tare` — the Re-tare command. Answers with the reading taken right after the
  tare and its classification, which is UNDER.

All three need a signed-in operator, like every other operator-facing route in the station.

### The Tare Command and the Classification

FR-18 says the result returns to UNDER after the re-tare. The classification is **not** invented
here: unit 001 owns it, and the shared kernel's `classify` is used as it is. The service:

1. asks the adapter to tare the scale;
2. takes the reading the adapter answered with (the device's own reading right after the tare);
3. classifies it against the target the caller gave.

The net weight of that reading is zero by construction — the device zeroed itself — so the
classification of a zero reading against a positive target is UNDER. The service **asserts** that
rather than assuming it: if the device answers a tare with a non-zero net weight, the service
raises `SCALE_TARE_NOT_APPLIED`, because a tare that did not take effect must not be reported as a
success. That check is the honest version of "the next reading is zero".

**The target is the caller's business, not the adapter's.** The tare route accepts the target and
the tolerance the weighing session is working to, because the classification needs them and the
adapter knows nothing about targets. The route takes them as a body and validates them.

### The Out-of-Order Rule

The story's edge case: "Out-of-order readings → latest by time wins."

The device stamps every reading with `readAt`. The stream keeps the reading with the **latest**
`readAt` and **drops** any reading that is older than the one it already holds. A reading with the
same `readAt` but a different value is also dropped, because the device cannot have produced two
different readings at the same instant and the station must not guess which one is real. The rule
lives in one place — `weight-stream.ts` — and it is the only place that decides which reading is
current.

### The 200 ms Bound

NFR-01 is a bound, so the test must assert the bound, not "the reading eventually arrives".

The test is **deterministic**: the stream takes an injected clock and an injected timer, so the
test drives time by hand. It asserts that the reading the station holds is at most
`MAX_DISPLAY_LAG_MS` (200) behind the reading's own timestamp, measured with the same injected
clock. No `sleep`, no real waiting, no flake.

The budget is checked in three places, because the lag is a chain:

1. The adapter's polling interval must leave room inside the bound.
2. The stream must push each reading as soon as it has it, not on the next tick.
3. The route must not buffer a reading behind another one.

### Dependencies

- **008-dummy-services** — the dummy scales are the device this bolt talks to. Required by the bolt's
  frontmatter and satisfied.
- **`@weighingms/shared`** — the kernel: `classify`, `WeightClassification`, `ScaleProfile`,
  `WeighingTarget`. Unit 001 owns classification and this bolt **reuses** it rather than
  reimplementing it.
- No other unit and no new package.

### Acceptance Criteria

- [ ] The displayed weight follows the dummy scale's value: a change on the device is visible in the
      stream
- [ ] A displayed reading lags its own timestamp by at most 200 ms, proved by a deterministic test
- [ ] Only the selected scale's readings are used: a stream for scale A never carries scale B's
      readings
- [ ] An out-of-order reading is dropped, and the latest reading by time wins
- [ ] After Re-tare the next reading is zero and the result is UNDER
- [ ] Re-tare on an unavailable scale shows an error and nothing changes
- [ ] Re-tare during a settling reading applies after the reading settles
- [ ] The re-tare does not touch the container's recorded tare (unit 003's business)
- [ ] The adapter's failure modes are typed: unavailable is 503, an unusable answer is 502
- [ ] Unit tests for the stream's ordering rule, the tare command and the adapter's translation;
      route tests with Supertest
- [ ] Type check, lint and format clean; the whole repository's tests still pass

### Technical Approach

- **Test-first.** The ordering rule and the tare command are business logic and get their tests
  before their code. The adapter gets tests against the fake device server, with fault injection for
  the failure paths.
- **The adapter never decides.** It translates and it reports. It does not know what UNDER means
  and it does not know what a target is.
- **The classifier is the kernel's.** The service calls `classify` from `@weighingms/shared`. No
  classification is written in this bolt.
- **No floating point.** Every quantity that crosses the boundary is whole milligrams. The device's
  wire format already speaks milligrams, so the adapter checks that the numbers are whole and
  refuses anything else.
- **The port is widened additively, never repurposed.** `ScalePort` is new in this bolt, so there is
  nothing to repurpose. Bolt 014 adds stability, unavailable detection and calibration to it
  **beside** the two methods below, and it must not change what these two mean. This is the same
  rule bolt 012 applied to `OrgatexPort`.

### Commands That Need Your Approval

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A live run against the dummy scales**: asked at the time; no database or Docker is needed.

### Risks and Open Points

- **The 200 ms bound is proved against the injected clock, not against a wall clock.** That is the
  only way to make the assertion deterministic, but it means the test proves the *budget* of the
  chain and not the behaviour of a real network. A live check against the running dummy is the
  complement, and it is offered separately.
- **The stream's polling interval is a configuration value.** The default is 50 ms, which is inside
  the 200 ms bound with room for the push. The dummy moves every 34 ms, so the default reads a
  little faster than the device changes — which is the right way round for a bound.
- **The device wire format is the dummy's proposed contract (UQ-9),** not a real scale's. When the
  real protocol is known, only `scale-client.ts` changes.
- **SSE holds a socket open per open weighing screen.** Acceptable for the one-station deployment;
  recorded as a known cost, not hidden.
- **Bolt 014 owns the unavailable *detection*.** This bolt only needs the error path that story 003
  asks for: a tare against an unreachable scale fails. Whether a scale is "unavailable" because it
  stopped answering, because it is not plugged in, or because it is out of calibration is bolt 014's
  question, and this bolt does not answer it.

### Out of Scope

Reading stability as a product rule (story 002, bolt 014), scale-unavailable detection (story 004,
bolt 014), calibration status (story 005, bolt 014), scanner events and the device status aggregate
(stories 006 and 007, bolt 015), the container's recorded tare (unit 003), the weighing screen
itself (unit 011) and the weighing session (unit 009).

### Checkpoint

The human checkpoint between stage 1 and stage 2 is **pending review**. This bolt was executed in a
single autonomous run, so the plan is presented for review and the implementation proceeded.
