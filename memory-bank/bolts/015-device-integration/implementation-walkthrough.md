---
stage: implement
bolt: 015-device-integration
created: 2026-12-04T14:45:00Z
---

## Implementation Walkthrough: device-integration (bolt 015: the scanner adapter and the device status aggregate)

### Summary

The two halves of unit 006 that are not about weight. The station can now **read a scan** from the
scanner device and **show honestly which devices are working**.

The scanner side is a port, an adapter, a stream and a service. The adapter speaks the dummy's
scanner endpoints and decides nothing; the stream owns the ordering rule and the unreadable-code
rule; the service owns the timer and is the single fan-out point, so a caller that polls and a
caller that watches the live stream never take the same scan away from each other.

The status side is a new module of its own, `src/api/src/devices/`. It holds one state per device,
refreshes them on a timer and answers one read of the strip. The read never calls a device: a
slow device would otherwise hold up the indicators of the devices that are fine, and the "slow
endpoint → unknown rather than ready" rule is only expressible if the station knows *when* it last
heard from a device.

### Structure Overview

Two new boundaries, and the seam between them is a port in both cases.

**The scanner side.** `src/api/src/scanner/scanner-port.ts` says, in business terms, "give me the
scans the device has" and "can the device be reached". `scanner-client.ts` is the only module that
knows the dummy's scanner endpoints exist; it translates the answers and turns the device's
failures into the station's typed errors. `scan-stream.ts` holds the station's rules: which scans are
new, in what order they are handed on, and which of them cannot be read. `scanner-service.ts` owns
the timer and hands each scan to everyone who is watching. `scanner-routes.ts` is the edge.

**The status side.** `src/api/src/devices/` is a new module rather than an addition to the scales
or the scanner, because the strip is about *all* the devices and none of them: it must not belong
to any one of them. `device-status-service.ts` asks each device through its own port, holds what it
learned, and answers one read. `device-status-routes.ts` is the edge.

The two are connected only by the fact that the status service asks the *scanner adapter* whether
the scanner is there. The service holds the adapter, not the scanner service, because availability
is a question about the device and the scan stream's job is the scans.

### Completed Work

- [x] `src/api/src/scanner/scanner-types.ts` - the adapter's business types: the four kinds of label
      the station recognises, the scan itself and the test for a type the station knows.
- [x] `src/api/src/scanner/scanner-errors.ts` - the adapter's typed failures: unavailable (503), an
      answer that cannot be used (502) and a scan that cannot be recognised (422).
- [x] `src/api/src/scanner/scanner-port.ts` - the port: the scans the device has, and whether the
      device can be reached at all.
- [x] `src/api/src/scanner/scanner-client.ts` - the HTTP adapter: the device's endpoint, the
      translation of every answer and the refusal of an answer that cannot be used.
- [x] `src/api/src/scanner/scan-stream.ts` - the scan stream: which scans are new, the order they
      are handed on in, the unreadable-code rule and the last scan the station read.
- [x] `src/api/src/scanner/scanner-service.ts` - the station's side: the timer, the fan-out to the
      watchers, the queue for the caller that polls and the last scan.
- [x] `src/api/src/scanner/scanner-routes.ts` - the three routes, including the event stream.
- [x] `src/api/src/scanner/testing/fake-device-server.ts` - the test double for the device side: a
      real HTTP server on an ephemeral port that answers whatever the test hands it.
- [x] `src/api/src/devices/device-types.ts` - the status aggregate's business types: the five device
      identifiers, the three states and the shape of one indicator and of the whole strip.
- [x] `src/api/src/devices/device-status-service.ts` - the status service: the refresh, the held
      state, the staleness rule and the read.
- [x] `src/api/src/devices/device-status-routes.ts` - the one route that shows the strip.
- [x] `src/api/src/orgatex/orgatex-status-port.ts` - the additive link check, on its own interface
      beside the untouched `OrgatexPort`.
- [x] `src/api/src/orgatex/orgatex-client.ts` - the adapter implements the new interface; the three
      read methods and the write methods are unchanged.
- [x] `src/api/src/scales/scale-port.ts` - the port gains one method beside the three bolt 013 wrote:
      `getStatus(scaleId)`.
- [x] `src/api/src/scales/scale-types.ts` - the scale's status: whether it is connected, and when
      its calibration is due.
- [x] `src/api/src/scales/scale-client.ts` - the scale adapter answers the new call, reading the
      device's status endpoint.
- [x] `src/api/src/printer/printer-port.ts` - the port gains `isAvailable()` beside `print`.
- [x] `src/api/src/printer/printer-client.ts` - the printer adapter answers it.
- [x] `src/api/src/printer/printer-errors.ts` - the unavailable error carries the device's own status
      when it has one.
- [x] `src/api/src/app.ts` - the scanner and device routes are mounted when their services are given.
- [x] `src/api/src/main.ts` - the adapters and the services are built and handed to the app; the
      scanner and the status service stop when the process shuts down.
- [x] `src/api/src/config/config.ts` - `SCANNER_BASE_URL`, read beside `SCALE_BASE_URL`.
- [x] `.env.example` - the scanner's and the printer's base URLs are named.

### Key Decisions

- **The transport is the dummy's read-back, and the port is transport-free.** The story leaves the
  transport open. `GET /api/scanner/events` is the only endpoint that *offers* events to a
  consumer; `POST /api/scanner/scan` is the presenter's way of making a scan happen, not a channel
  a station can subscribe to. A real keyboard-wedge scanner writes into the browser's focused field
  rather than into the API, so a push from the API side would have to be synthesised by something
  that is not there yet. When the real transport is designed, only the adapter changes — the same
  rule bolt 013 applied to the scale.
- **The ordering rule has one home and it is the device's order.** The station asks for the whole
  list on every poll, keeps the id of the last event it delivered and hands on the events it has
  not delivered yet *in the order the device listed them*. It never sorts by its own clock and never
  reorders, so two scans in quick succession — two consecutive entries in the device's list — are two
  consecutive deliveries.
- **An unreadable scan is a shape check, never a lookup.** The station refuses a scan whose type is
  not one of the four, or whose code is missing or blank. It never asks another system what the code
  means: that is units 002, 003, 008 and 009's business, and a lookup would make the rule depend on
  another system's state — a perfectly good batch card would become "unknown" because the OrgaTEX
  link was down.
- **A refused scan does not move the station's place in the device's list.** It is reported as a
  typed failure and it is not counted as read, so it is neither silently swallowed nor retried for
  ever. The station's mark stays where it was, and the next read moves past it.
- **The service is the fan-out point, and the stream has no timer.** The first cut had the stream
  polling on its own timer and both the polling route and the event-stream route draining the same
  queue, so a poller could steal a scan from a watcher. The service now owns the timer and hands
  every scan to every watcher *and* keeps the ones nobody took. A caller that polls and a caller
  that watches never take the same scan away from each other.
- **The status aggregate is held and refreshed, not computed on read.** A read that computed the
  state fresh would call five devices and be as slow as the slowest one — one slow scale would hold
  up the printer's indicator. And the staleness rule needs the *age* of each state, which a
  state computed on read does not have.
- **`UNAVAILABLE` and `UNKNOWN` are distinct and the difference is kept.** `UNAVAILABLE` is a fact:
  the device told the station it is down. `UNKNOWN` is an absence of information: the station does
  not know. A slow endpoint is unknown, never ready and never unavailable, because the station has
  not been told the device is down.
- **Only `READY` ages out.** The first cut aged every state out after the bound, so a device that
  had said "I am down" quietly became unknown. A device that says it is down stays `UNAVAILABLE`;
  only a state the station can no longer vouch for — a ready one that has stopped being confirmed —
  ages to `UNKNOWN`.
- **"Cannot be reached" and "says it is down" are different answers.** The first cut conflated them:
  the adapter returned "not available" both when the device answered 503 and when the network
  failed. The typed error now carries the device's own status when it has one, and the clients
  answer "not available" only for a 503 and re-throw otherwise. The status service then tells the
  two apart: a thrown error means the device was unreachable, so the previous state ages; a `false`
  means the device said it is down.
- **The five indicators are the five the mockup names.** The UI analysis (element E15) reads "Scale
  3 kg and 32 kg, Scanner, Printer, OrgaTEX link time", and the story says the same five. The first
  four are devices with an availability state; the fifth is the link to the outside OrgaTEX system,
  and it carries the link time beside its state.
- **The link time is the station's own clock.** The outside system's answer carries no timestamp, so
  the station cannot report the outside system's clock; it reports when it last heard from it. That
  is the honest reading of "link time".
- **The link check rides on a new interface.** `OrgatexPort` is untouched, because bolt 017 fakes
  it and that promise stands. `checkLink()` lives on `OrgatexStatusPort extends OrgatexPort`, and
  the adapter implements the wider type.
- **The ports were widened additively, never repurposed.** `ScalePort` gains `getStatus` beside its
  three methods; `PrinterPort` gains `isAvailable` beside `print`. Bolt 014 widens `ScalePort`
  further, beside these.
- **The link check uses the lightest call the outside system offers.** `getAllBatches()`, because a
  link check with an endpoint of its own would be a contract the dummy does not have, and inventing
  one would mean the training contract stops describing the real one.

### Deviations from Plan

- **The plan put the timer in the stream; the timer is in the service.** The plan described the
  stream as polling the adapter on a timer and the service as answering "what is the last scan".
  The split was redrawn during the implementation: the service is the fan-out point, so it is the
  thing that reads the device and hands the scans on, and the stream became a pure "read once"
  component with no timer of its own. The reason is recorded above — the polling route and the
  event-stream route would otherwise compete for the same queue.
- **The plan said the port would be "give me the scans that have not been delivered yet"; it says
  "give me the scans the device has".** The station keeps its own mark of the last delivered id, so
  the port does not have to know about delivery. A real device with a cursor would be able to
  answer the port as it is.
- **The plan's bound discussion said the detection bound was "at most six seconds" and therefore
  outside the story's five.** The implementation measures the bound from the moment the device
  stops answering, which is how the story phrases it, and keeps the two bounds apart: detection
  (the device is asked once a second, so a device that says it is down is `UNAVAILABLE` in about a
  second) and staleness (a state older than five seconds is `UNKNOWN`). Both are implemented and
  both are proved with the injected clock.
- **The plan did not name the printer's availability call.** The printer port gains `isAvailable()`,
  which the adapter answers with the lightest read the device offers.

### Dependencies Added

None. The scanner adapter uses the platform's `fetch` and the status service uses the platform's
`setInterval`. No package was installed.

### Developer Notes

- **`ScalePort` is the file bolt 014 widens further.** It must add its methods beside `getWeight`,
  `tare`, `listScales` and `getStatus`, not change what those mean.
- **`ScannerPort` and `PrinterPort` carry an availability question.** `isAvailable()` answers `false`
  only when the device says it is down; it re-throws when the device cannot be reached. A caller
  that wants "unreachable" must catch, and a caller that wants "down" must not.
- **`SCANNER_BASE_URL` defaults to the dummy's address.** A real scanner gets its own address and
  only `scanner-client.ts` changes.
- **The scanner and the status service stop when the process shuts down,** so a restart does not
  leave a poll running against a device that is no longer there.
- **The event stream reports an unreadable scan as an `error` event, not a broken connection.** The
  browser can show "the scan could not be read" and keep the stream open.
- **`readNow()` is for a caller that wants a scan right now.** It reads the device once and returns
  the scans nobody has taken, so it takes them.
- **The strip's read never calls a device.** A later bolt that needs to force a refresh must go
  through the service's own refresh, not through the route.

### Checkpoint

The human checkpoint between stage 2 and stage 3 is **pending review**. This bolt was executed in
a single autonomous run, so the implementation is presented for review and the tests proceeded.
