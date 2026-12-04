---
stage: complete
bolt: 015-device-integration
created: 2026-12-04T07:55:00Z
---

## Bolt Summary: device-integration (bolt 015)

The closing record of the bolt: what it delivered, what the later bolts must match, and what a
reviewer should look at.

### What Was Delivered

**Story 006 — scanner events (FR-39).** The station reads the scanner's events, recognises the
four kinds of label the station knows, and refuses anything else.

**Story 007 — device status aggregate (FR-40).** The strip carries five indicators, each with
one of three states, and it never shows "ready" for a device the station has stopped hearing from.

### How a Scan Reaches the App

The dummy scanner offers two endpoints: `POST /api/scanner/scan` (the *presenter* pushes a scan
in) and `GET /api/scanner/events` (the device hands back the scans it has delivered, oldest first).

**This bolt chose polling of `GET /api/scanner/events`.** The push endpoint is the presenter's
way of making a scan happen; it is not a channel the station can subscribe to. A real
keyboard-wedge scanner writes into the browser's focused field, so a push from the API side would
have to be synthesised by something that does not exist yet. The read-back is the only endpoint
that *offers* events to a consumer, and it is the shape a real device would need behind it: the
device holds the scans, the station asks for the ones it has not seen.

The port is transport-free (`ScannerPort.listScans()` / `.isAvailable()`), so when the real
scanner's transport is designed, only the adapter changes.

### How the Ordering Is Guaranteed

The device hands back the **whole list** on every read, and every entry carries its own
`eventId` and `scannedAt`. The station therefore:

- asks for the whole list on every poll;
- keeps **the set of ids it has looked at** — not only the last one, because the device re-lists
  everything;
- delivers only the ids it has not seen, **in the order the device listed them**.

The ordering rule has exactly one home: `isNewScan` in `scan-stream.ts`. The station never sorts
by its own clock and never reorders, so two scans in quick succession come out as two consecutive
entries in the device's list.

### The Five Indicators and Their States

| Order | `deviceId` | Label | How it is asked |
|-------|------------|-------|----------------|
| 1 | `precision` | Scale 3 kg | `scale.getStatus("precision")` |
| 2 | `heavy-duty` | Scale 32 kg | `scale.getStatus("heavy-duty")` |
| 3 | `scanner` | Scanner | `scanner.isAvailable()` |
| 4 | `printer` | Printer | `printer.isAvailable()` |
| 5 | `orgatex` | OrgaTEX | `orgatex.checkLink()` |

The five are the ones the story's UI/UX line names ("both scales, scanner, printer, OrgaTEX link
time") and the mockup's element E15 names ("Scale 3 kg and 32 kg, Scanner, Printer, OrgaTEX link
time").

**Three states, and no fourth:**

- **`READY`** — the device answered within the last five seconds and said it is working.
- **`UNAVAILABLE`** — the device answered and said it is down (the dummy's fault injection answers
  503; a scale reports `isConnected: false`).
- **`UNKNOWN`** — the station has no recent answer: the endpoint was slow, it timed out, or it
  has not been asked yet.

`UNAVAILABLE` is a fact the device stated; `UNKNOWN` is an absence of information. They are kept
apart deliberately, and the distinction is what makes the story's slow-endpoint edge case honest:
a slow endpoint is never `READY`, and it is not `UNAVAILABLE` either, because nobody told the
station the device was down.

### The Five-Second Bound and Slow → Unknown

**The rule.** The service refreshes each device on a timer (`DEVICE_STATUS_REFRESH_MS`, 1 000 ms).
A state is *fresh* while it is younger than `DEVICE_STATUS_STALE_MS` (5 000 ms). A state that has
aged past the bound is no longer believed, and the indicator becomes `UNKNOWN`.

**The rule has one home**: `stateAt(held, nowMs, staleMs)` in `device-status-service.ts`. It is a
pure function of the held state and the clock, so it is tested on its own.

**The clock and the timer are injected** (`StatusClock`, `StatusTimer`), in the pattern bolt 013
established for the live weight. The test moves the clock by hand — one millisecond inside the
bound is still `READY`, one millisecond outside it is `UNKNOWN` — and no test ever sleeps. A real
clock would only prove how fast the machine that ran the suite is.

**The two bounds are different things, and both are implemented:**

- **Detection** — the device is asked once a second, so a device that says it is down is
  `UNAVAILABLE` within about a second. This is the story's "when 5 seconds pass, then its
  indicator changes", satisfied with a wide margin. The refresh interval is asserted to be shorter
  than the bound.
- **Staleness** — a `READY` state older than five seconds becomes `UNKNOWN`. This is the
  slow-endpoint rule, and it is what stops the strip claiming a device is ready when the station
  has stopped hearing from it.

**The aggregate is held and refreshed, not computed on read.** A read that called five devices
would be as slow as the slowest one, so one slow scale would hold up the printer's indicator. And
the staleness rule is only expressible if the station knows *when* it last heard from a device: a
state computed on read has no age; a held state has one. So `GET /devices/status` is a plain
lookup and never touches a device.

### What Later Bolts Must Match

**New port methods, added beside the old ones and never in place of them:**

| Port | Method added | Notes |
|------|--------------|-------|
| `ScalePort` | `getStatus(scaleId)` | Answers `{ isConnected }`. Bolt 014 widens the same port further, beside this. |
| `PrinterPort` | `isAvailable()` | Answers `boolean`. |
| `OrgatexStatusPort` (a **new** interface) | `checkLink()` | Answers the instant the link answered. `OrgatexPort` itself is **untouched** — bolt 017 fakes that port and the promise stands. `OrgatexWritePort` is untouched too. |

**New routes** — all need a signed-in operator, like every other operator-facing route:

| Route | Answer |
|-------|--------|
| `GET /scanner/scans` | `{ scans: [...], failures: [...] }` — the scans nobody has taken yet, oldest first. |
| `GET /scanner/scans/stream` | Server-sent events. `data:` for each scan, `event: error` for a scan that could not be read. |
| `GET /scanner/last` | `{ scan: {...} }` or `{ scan: null }`. |
| `GET /devices/status` | `{ devices: [...], orgatexLinkAt, readAt }` — the five indicators in strip order. |

**The scan's wire shape**, as the browser receives it:

```json
{ "eventId": "SCAN-00001", "type": "BATCH_CARD", "code": "B-24187",
  "scannedAt": "2026-12-04T08:00:00.000Z", "receivedAt": "2026-12-04T08:00:00.000Z" }
```

**The four scan types, and no fifth**: `BATCH_CARD`, `DYESTUFF_BARCODE`, `OPERATOR_BADGE`,
`CONTAINER_TAG`.

**The indicator's shape**: `{ deviceId, label, state, lastSeenAt, checkedAt }`. `lastSeenAt` is
`null` when the device has never answered — there is no instant to report, and inventing one
would be a lie.

Bolts 018, 019, 022, 028, 029 and 031 build on these shapes and must match them.

### The Tests

**166 new tests in 10 new files.** The repository's suite went from 1 214 tests in 79 files to
**1 380 tests in 89 files**, all green. Coverage: `api/src/scanner` 94.63% statements / 87.50%
branches, `api/src/devices` 89.74% statements / 87.50% branches, the whole workspace 98.61%
statements / 95.84% branches.

The tests found three real defects in the implementation, all fixed and now covered — see the
test walkthrough.

### What a Reviewer Should Check

1. **The polling choice.** The story called the transport an open design item. This bolt chose the
   dummy's read-back over a push, on the grounds that the push endpoint is the presenter's input
   rather than a subscription channel. If the real scanner is a keyboard wedge, the browser may
   become the source of the scan instead of the API — the port and the rules stay, so only the
   adapter and possibly the route change.
2. **The shape check, not a lookup.** "Unknown code" is decided by the *shape* of the scan (an
   unknown type, or a blank or missing code), never by asking another system what the code
   refers to. A lookup would put the weighing workflow's business inside the adapter and would
   make the rule depend on the OrgaTEX link's state.
3. **The two bounds.** Detection (the device is asked every second) and staleness (a state older
   than five seconds is unknown) are separate rules with separate tests. The reviewer's judgement
   call is whether "within five seconds" should be read as detection-from-the-moment-it-goes-down
   (this bolt's reading) or as an absolute ceiling on the time between the fault and the change.
4. **The OrgaTEX link time is the station's own clock.** The outside system's answer carries no
   timestamp, so the station reports when it last *heard* from it. That is the honest reading of
   "link time".
5. **The five identifiers.** `precision` and `heavy-duty` are the scale ids the dummy uses;
   `scanner`, `printer` and `orgatex` are the strip's own.

### Not Implemented, and Why

- **The API process was not started against the running dummy services.** The route tests open a
  real socket against the app, so the wire format of the stream and of the strip are covered; what
  is not covered is the API's own configuration pointing at the dummy. Worth one run before the
  UI bolts build on it.
- **`isDeviceId` has no caller yet.** `device-types.ts` sits at 66.66% statements because of it.
  It is the vocabulary guard for a later bolt that reads a device id from outside, and it is
  exported and documented for that reason.
- **Historical device logs.** The story puts them out of scope.

### Checkpoint

The human checkpoints after stages 1, 2 and 3 are **pending review**. This bolt was executed in a
single autonomous run, so the plan, the walkthrough and the tests are presented for review.
