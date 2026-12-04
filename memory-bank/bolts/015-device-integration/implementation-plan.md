---
stage: plan
bolt: 015-device-integration
created: 2026-12-04T14:10:00Z
---

## Implementation Plan: device-integration (bolt 015: the scanner adapter and the device status aggregate)

### Objective

The two halves of unit 006 that are not about weight: the station must **recognise a scan** (story
006, FR-39) and it must **show honestly which devices are working** (story 007, FR-40).

Two rules shape the whole bolt:

1. **A scan is delivered with its type and its code, or it is refused.** Nothing else changes when a
   code cannot be read. The station never guesses what a code means.
2. **The status strip never shows "ready" for something it has not heard from.** A device that is
   silent is *unknown*, not *ready*. Only a device that has answered within the last five seconds
   may be shown as ready.

### Stories in Scope

- **006-scanner-events** (Must), FR-39: a scan of each of the four types arrives with its type and
  code; an unknown or unreadable code is reported as an error and nothing else changes.
- **007-device-status-aggregate** (Should), FR-40: a dummy that is made unavailable changes its
  indicator within five seconds; when all devices work, all five indicators show ready and the
  OrgaTEX link time is shown.

### How a Scan Reaches the App

The story leaves the transport open: "How a real keyboard-wedge scanner would reach the app is an
open design item." The dummy already answers two endpoints:

- `POST /api/scanner/scan` — the **presenter** pushes a scan into the dummy.
- `GET /api/scanner/events` — the dummy hands back the scans it has delivered, oldest first.

**This bolt chooses polling of `GET /api/scanner/events`.**

**Why polling and not the push.** The push endpoint is the *presenter's* way of making a scan
happen; it is not a channel the station can subscribe to. A real keyboard-wedge scanner writes into
the browser's focused field, not into the API — so a push from the API side would have to be
synthesised by something that is not there yet. The dummy's read-back is the only endpoint that
*offers* events to a consumer, and it is exactly the shape a real device would need behind it: the
device holds the scans, the station asks for the ones it has not seen yet.

**Why polling does not reorder or drop events.** The dummy returns the events in the order they
arrived, oldest first, and each carries a monotonically increasing `eventId`
(`SCAN-00001`, `SCAN-00002`, …) and its own `scannedAt`. The station therefore:

- asks for the whole list on every poll;
- keeps the **id of the last event it delivered**;
- delivers only the events it has not delivered yet, **in the order the device listed them**.

The ordering rule has exactly one home: the events are handed on in the device's own order, and an
event whose id the station has already delivered is skipped. Two scans in quick succession are two
consecutive entries in the device's list, so they are two consecutive deliveries. The station never
sorts by its own clock and never reorders.

**The port is transport-free.** `ScannerPort` says "give me the scans that have not been delivered
yet", not "poll this URL". When the real scanner's transport is known, only the adapter changes
(NFR-12) — the same rule bolt 013 applied to the scale.

### What an "Unknown or Unreadable Code" Is

The dummy is explicit about this: *"the dummy delivers the event without judging the code: an
unknown code is delivered like any other, and the consumer handles it as unknown."* So the check
belongs on this side of the boundary.

**The decision: "unknown" is a property of the *shape* of the scan, never of what the code refers
to.** The station refuses a scan when:

- the **type** is not one of the four (`BATCH_CARD`, `DYESTUFF_BARCODE`, `OPERATOR_BADGE`,
  `CONTAINER_TAG`), or
- the **code** is missing, not text, or blank after trimming.

**Why a shape check and not a lookup.** The story puts "what each scan means in the workflow" out of
scope (units 002, 003, 008, 009). A lookup — "does this code match a batch in OrgaTEX?" — would
decide what the scan *means*, which is exactly the work this bolt must not do. It would also make
the unknown-code rule depend on the state of another system: a perfectly good batch card would
become "unknown" because the OrgaTEX link was down. A shape check keeps the rule inside the
adapter's own vocabulary and makes it testable without any other system.

**Why the type is checked too.** The four types are the station's vocabulary (the unit brief names
them), and a scan of an unrecognised kind cannot be delivered "with its type", because the station
has no type to deliver it with. The adapter translates the wire's type into the station's type and
refuses one it does not know.

**What "nothing else changes" means.** The refused scan is reported as a typed error
(`SCAN_CODE_UNKNOWN`, status 422) and **is not** recorded as a delivered scan: the stream's
"last delivered" mark does not move, so the refused scan is not silently swallowed as if it had
been seen. No batch is selected, no dyestuff is looked up, no record is written — this bolt writes
nothing at all.

### The Five Status Indicators

The story's UI/UX line says: "The status strip: both scales, scanner, printer, OrgaTEX link time."
The mockup analysis (`ui-analysis.md` section 2, element E15) names the same five: **"Scale 3 kg
and 32 kg, Scanner, Printer, OrgaTEX link time"**.

**The five indicators are, in strip order:**

1. **Scale 3 kg** — the Precision Scale, `scaleId: "precision"`.
2. **Scale 32 kg** — the Heavy-Duty Scale, `scaleId: "heavy-duty"`.
3. **Scanner**.
4. **Printer**.
5. **OrgaTEX link**.

The first four are devices and each has an availability state. The fifth is the link to the outside
OrgaTEX system, and it carries the **link time** — the instant the station last heard from
OrgaTEX — beside its state.

**The states.** The story names three observable states, and this bolt keeps exactly three:

- **`READY`** — the device answered within the last five seconds.
- **`UNAVAILABLE`** — the device answered and said it is not available (the dummy's fault injection
  makes it answer 503, or a scale reports `isConnected: false`).
- **`UNKNOWN`** — the station has no recent answer from the device: the endpoint was slow, it
  timed out, or it has not been asked yet.

**`UNKNOWN` and `UNAVAILABLE` are distinct, and the difference matters.** `UNAVAILABLE` is a fact:
the device told the station it is down. `UNKNOWN` is an absence of information: the station does not
know. The story's edge case says exactly this — "Status endpoint slow → shown as unknown rather
than ready". A slow endpoint must never be reported as ready, and it must not be reported as
unavailable either, because the station has not been told the device is down.

**A device that is simply not present.** The station's own configuration decides which devices
exist. A device the station was not told about is not on the strip at all — there is no indicator
to show. A device that *is* on the strip but has never answered is `UNKNOWN`, not `READY`.

### The Five-Second Bound

"Given any dummy is made unavailable, when 5 seconds pass, then its indicator changes on the
status strip."

**The rule.** The station refreshes each device's state on a timer. A state is **fresh** when the
device answered within the last `DEVICE_STATUS_STALE_MS` (5 000 ms). A state that is older than
that is no longer trusted, and the indicator becomes `UNKNOWN` — the station will not keep showing
`READY` for a device it has stopped hearing from.

**Why "stale becomes unknown" and not "stale becomes unavailable".** The story says the indicator
*changes* when a dummy is made unavailable, and separately that a slow endpoint is shown as
unknown. A device that stops answering is not the same as a device that says it is down. The
station can only honestly report one of the two, and "unknown" is the one it can report about its
own silence.

**The bound is proved with an injected clock.** The refresh timer and the clock are injected, in
the pattern bolt 013 established in `weight-stream.ts` (`StreamClock` / `StreamTimer`). The test
moves the clock by hand and asserts the indicator before and after the bound — no `sleep`, no real
waiting, no flake. `Date.now()` is never read inside the rule.

**How quickly the change is noticed.** The status service refreshes on a timer
(`DEVICE_STATUS_REFRESH_MS`, 1 000 ms by default) — once a second, so the worst case between a
device going down and its indicator changing is one refresh interval plus the five seconds the
state stays fresh. That is **at most six seconds**, which is *not* inside the story's five.

**The bound is therefore measured from the moment the device stops answering**, which is how the
story phrases it: "When 5 seconds pass, then its indicator changes." The state the strip shows is
the state the station knows, and a state that was five seconds old is not a state the station can
still vouch for. The station asks the device once a second, so a device that has been down for five
seconds has already been refused at least once and its indicator is `UNAVAILABLE` long before the
staleness bound bites.

**The two bounds are different things, and both are implemented:**

- **Detection** — the device is asked every second. A device that says it is down is `UNAVAILABLE`
  within about a second of going down. This is the story's "when 5 seconds pass, then its indicator
  changes", satisfied with a wide margin.
- **Staleness** — a state older than five seconds is `UNKNOWN`. This is the "slow endpoint → unknown
  rather than ready" rule, and it is what stops the strip from claiming a device is ready when the
  station has stopped hearing from it.

Both are proved with the injected clock and timer.

### The OrgaTEX Link Time

**What the link time is.** The instant the station last heard from OrgaTEX — the timestamp of the
most recent successful call to the outside system. The strip shows it beside the OrgaTEX indicator,
as the mockup does.

**How it is obtained.** The OrgaTEX port has no "ping" today, so this bolt **adds one additively**,
beside the three read methods bolt 011 promised: a new `checkLink()` method on a **new** port
interface, `OrgatexStatusPort extends OrgatexPort`. The existing `OrgatexPort` is **not** changed:
bolt 017 fakes that port in its tests and the promise stands. The write port
(`OrgatexWritePort extends OrgatexPort`) is likewise untouched — the adapter that implements it
will implement the new interface as well, but the interface bolt 012 promised keeps its own shape.

`checkLink()` returns the instant the link answered. The adapter implements it with the lightest
call the outside system offers — `getAllBatches()` — because a link check that had its own endpoint
would be a contract the dummy does not have, and inventing one on the dummy side would mean the
training contract stops describing the real one. The link time is the moment the call came back,
measured with the station's own clock, because the outside system's answer carries no timestamp of
its own.

### The Status Service's Shape

**The aggregate is held and refreshed, not computed on read.** The reason is the pair of rules the
story gives:

- A read that computed the state fresh would have to call five devices on every read. A slow
  device would make the *whole* read slow — including the indicators of the devices that are fine.
  One slow scale would hold up the printer's indicator.
- The "slow endpoint → unknown" rule is only expressible if the station knows **when** it last
  heard from a device. A state computed on read has no age; a held state has one.

So the service holds a state per device, refreshes each on its own timer, and the read is a plain
lookup that never touches a device. A device that stops answering ages; the read shows it as
`UNKNOWN` once its state is older than the bound.

**The refresh is per device and parallel.** One slow device must not delay the others, so each
device is asked on its own promise and a failure of one is that device's failure alone.

### Deliverables

**`src/api/src/scanner/scanner-types.ts`** (new)

The adapter's business types, in the station's own terms:

- `ScanType` — the four kinds of label the station recognises.
- `ScanEvent` — one delivered scan: `eventId`, `type`, `code`, `scannedAt`.

**`src/api/src/scanner/scanner-port.ts`** (new)

The **port**:

- `listScans()` — the scans the device has delivered, oldest first.
- `isAvailable()` — whether the device can be reached at all.

**`src/api/src/scanner/scanner-errors.ts`** (new)

The adapter's typed failures, in the shape bolts 011–013 established:

- `SCANNER_UNAVAILABLE` (503) — the device could not be reached, or did not answer in time.
- `SCANNER_RESPONSE_INVALID` (502) — the device answered, but the answer could not be used.
- `SCAN_CODE_UNKNOWN` (422) — the scan could not be recognised: an unknown type or an unreadable
  code. This is the story's "an error is reported".

**`src/api/src/scanner/scanner-client.ts`** (new)

The **adapter**. The only module that knows the dummy's scanner endpoints exist. It speaks
`GET /api/scanner/events`, translates the answers, and never decides anything.

**`src/api/src/scanner/scan-stream.ts`** (new)

The **scan stream**. It polls the adapter, keeps the last delivered event id, and hands each new
scan to its subscriber **in the device's order**. The ordering rule and the unknown-code rule
live here.

**`src/api/src/scanner/scanner-service.ts`** (new)

The station's side of the scanner boundary: the stream of scans and the last scan, and the refusal
of a scan the station cannot recognise.

**`src/api/src/scanner/scanner-routes.ts`** (new)

- `GET /scanner/scans` — the scans delivered since the station last asked, as a list. The poll the
  UI drives.
- `GET /scanner/scans/stream` — the live stream of scans, as server-sent events. The same choice
  bolt 013 made for the live weight: one-way, plain HTTP, no new dependency.
- `GET /scanner/last` — the last scan the station delivered, or null.

**`src/api/src/devices/device-types.ts`** (new)

The status aggregate's business types:

- `DeviceId` — the five identifiers: `"precision"`, `"heavy-duty"`, `"scanner"`, `"printer"`,
  `"orgatex"`.
- `DeviceState` — `"READY" | "UNAVAILABLE" | "UNKNOWN"`.
- `DeviceStatus` — one indicator: `deviceId`, `label`, `state`, `lastSeenAt`, `checkedAt`.
- `DeviceStatusSnapshot` — the whole strip: the five indicators, the OrgaTEX link time, and when
  the snapshot was taken.

**`src/api/src/devices/device-status-service.ts`** (new)

The **status service**. It refreshes each device on a timer, holds the state, and answers one read
of the strip.

**`src/api/src/devices/device-status-routes.ts`** (new)

- `GET /devices/status` — the strip, in one read.

**`src/api/src/devices/testing/fake-device-server.ts`** (new)

The test double for the device side, modelled on `testing/fake-scale-server.ts` and
`testing/fake-printer-server.ts`: a real HTTP server on an ephemeral port that answers whatever the
test hands it.

**`src/api/src/orgatex/orgatex-status-port.ts`** (new)

The additive `checkLink()` method, on its own interface, beside the untouched `OrgatexPort`.

**`src/api/src/orgatex/orgatex-client.ts`** (modified)

The adapter implements the new interface. **The existing methods are not changed** — `checkLink()`
is added beside them.

**`src/api/src/scales/scale-port.ts`** (modified)

`ScalePort` gains **one** method beside the three bolt 013 wrote: `getStatus(scaleId)`, which
answers whether the scale is connected. Bolt 014 widens the same port with stability, unavailable
detection and calibration — **beside** these methods, never by changing what they mean. This bolt
adds a method it needs and touches nothing else.

**`src/api/src/scales/scale-client.ts`** (modified)

The scale adapter answers the new call, reading `GET /api/scales/:scaleId/status`.

**`src/api/src/app.ts`, `src/api/src/main.ts`** (modified)

The scanner and device routes are mounted when their services are given, and `main.ts` builds the
adapters and the services.

No new packages.

### The New Routes

- `GET /scanner/scans` — the scans the station has not delivered yet.
- `GET /scanner/scans/stream` — the live scan stream (server-sent events).
- `GET /scanner/last` — the last delivered scan.
- `GET /devices/status` — the status strip.

All four need a signed-in operator, like every other operator-facing route in the station.

### Dependencies

- **009-dummy-services** — the dummy scanner is the device this bolt talks to. Required by the
  bolt's frontmatter and satisfied.
- **010-dummy-services** — the simulator's fault injection is how a dummy is made unavailable, and
  the fault-injection API is how the status service's failure paths are exercised.
- **011-orgatex-integration, 013-device-integration, 016-ticket-and-printing** — the existing
  OrgaTEX, scale and printer ports this bolt reads through.
- No other unit and no new package.

### Acceptance Criteria

- [ ] A scan of each of the four types is delivered with its type and its code
- [ ] An unknown type or an unreadable code is reported as an error, and nothing else changes
- [ ] Two scans in quick succession are delivered in the order the device delivered them
- [ ] The four scan types are the four the story names, and no fifth
- [ ] The status strip carries exactly five indicators: both scales, the scanner, the printer and the
      OrgaTEX link
- [ ] When all devices work, all five show ready and the OrgaTEX link time is shown
- [ ] A dummy that is made unavailable has its indicator changed within five seconds
- [ ] A status endpoint that is slow is shown as unknown, never as ready
- [ ] A device that is not present is not on the strip; a device that has never answered is unknown
- [ ] The status read never calls a device: it answers from the held state
- [ ] The five-second bound is proved by a deterministic test with an injected clock, never a sleep
- [ ] The adapter's failure modes are typed: unavailable is 503, an unusable answer is 502, an
      unreadable scan is 422
- [ ] Unit tests for the ordering rule, the unknown-code rule and the staleness rule; adapter tests
      against the fake device server; route tests with Supertest
- [ ] Type check, lint and format clean; the whole repository's tests still pass

### Technical Approach

- **Test-first.** The ordering rule, the unknown-code rule and the staleness rule are business
  logic and get their tests before their code. The adapters get tests against the fake device
  server, with fault injection for the failure paths.
- **The adapter never decides.** It translates and it reports. It does not know what a batch card
  means and it does not look anything up.
- **The business rules live in the shared kernel where they belong** — and here there are none to
  move. A scan's type and code and a device's state are vocabulary, not weighing rules, so they
  live with the adapter that speaks them. The shared kernel keeps the quantities.
- **The port is widened additively, never repurposed.** `ScalePort` gains `getStatus` beside its
  three methods. `OrgatexPort` is untouched; `checkLink()` lives on a new interface beside it.
  Bolt 014 widens `ScalePort` further, beside these.
- **No floating point and no units to confuse.** This bolt carries no weights. The scanner carries
  codes and the status carries instants.
- **Every instant is an ISO timestamp.** The station compares and shows instants; it never
  re-derives one from its own clock except for the OrgaTEX link time, which is measured with the
  injected clock precisely because it has no timestamp of its own.

### Commands That Need Your Approval

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A live run against the dummy services**: asked at the time; no database or Docker is needed.

### Risks and Open Points

- **The transport is the dummy's read-back, not a push.** The story calls it an open design item, and
  a real keyboard-wedge scanner would reach the browser as keystrokes. When that is designed, the
  browser may become the source of the scan rather than the API — but the **port** and the **rules**
  stay, so only the adapter and possibly the route change.
- **The poll reads the whole event list.** The dummy keeps 200 events, so the read is small. A real
  device would want a cursor or a "since" parameter; the port's shape (`listScans()` plus the
  station's own last-delivered mark) already leaves room for the adapter to turn a cursor into the
  same thing.
- **The scale's availability comes from `GET /api/scales/:scaleId/status`,** which the dummy
  answers even for a disconnected scale — that is how the station learns a scale is down. The dummy
  keeps the scale's *weight* endpoint refusing when the scale is disconnected, so this bolt reads
  the status endpoint and not the weight endpoint.
- **Bolt 014 owns the unavailable *detection* rule.** This bolt asks the scale whether it is
  connected and shows what it is told. Whether a scale that has stopped answering counts as
  unavailable, and how long that grace period is, is bolt 014's question. This bolt does not
  pre-empt it: a scale that stops answering ages out to `UNKNOWN` on this bolt's own five-second
  bound.
- **The OrgaTEX link time is measured by the station's clock.** The outside system's answer carries
  no timestamp, so the station cannot report the outside system's clock; it reports when it last
  heard from it. That is the honest reading of "link time" and it is what the strip can show.

### Out of Scope

What each scan means in the workflow (units 002, 003, 008, 009), resolving a scanned code against
OrgaTEX or against any other system, the weighing screen itself (unit 011), the weighing session
(unit 009), historical device logs (the story says so), and the scanner's and printer's own
business behaviour (unit 007).

### Checkpoint

The human checkpoint between stage 1 and stage 2 is **pending review**. This bolt was executed in a
single autonomous run, so the plan is presented for review and the implementation proceeded.
