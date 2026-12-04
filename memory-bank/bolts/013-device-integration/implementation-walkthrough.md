---
stage: implement
bolt: 013-device-integration
created: 2026-12-04T13:20:00Z
---

## Implementation Walkthrough: device-integration (bolt 013: the scale adapter)

### Summary

The scale side of unit 006. The station can now read a live weight from the selected scale and
re-tare it. The adapter speaks the device's wire format and nothing else does; the business rules
live beside it and reach the device through a port, so a real scale would replace only the adapter.
The live weight travels to the browser as server-sent events, and the reading it carries is always
classified by the shared kernel, so the API and the UI can never come to different verdicts about the
same reading.

### Structure Overview

The bolt has two halves, and the boundary between them is the port.

On the outside, `src/api/src/scales/scale-client.ts` holds the adapter. It speaks the device's
endpoints, translates the answers and turns the device's failures into the station's typed errors.
It decides nothing: it does not know what a target is, and it does not know what UNDER means.

On the inside, `src/api/src/scales/weight-stream.ts` and `src/api/src/scales/scale-service.ts` hold
the station's rules. The stream polls the adapter, keeps the latest reading and refuses to go
backwards in time. The service answers "what is the weight" and "re-tare the scale", and it asks the
kernel's classifier for the verdict.

`src/api/src/scales/scale-routes.ts` is the edge: it turns the browser's requests into calls on the
service and the service's answers back into responses.

### Completed Work

- [x] `src/api/src/scales/scale-port.ts` - the port: the two calls the station makes of a scale, in
      business terms with no wire format and no units.
- [x] `src/api/src/scales/scale-types.ts` - the adapter's business types: the reading, the scale
      summary and the tare's result, every weight in whole milligrams with its unit in the name.
- [x] `src/api/src/scales/scale-errors.ts` - the adapter's typed failures: unavailable (503),
      unusable answer (502) and a tare that did not take effect (502).
- [x] `src/api/src/scales/scale-client.ts` - the HTTP adapter: the device's endpoints, the
      translation of every answer and the refusal of an answer that cannot be used.
- [x] `src/api/src/scales/weight-stream.ts` - the live weight stream: the polling, the ordering
      rule and the lag the stream reports for each reading.
- [x] `src/api/src/scales/scale-service.ts` - the station's rules: the latest reading, the
      classification and the re-tare command.
- [x] `src/api/src/scales/scale-routes.ts` - the four routes, including the event stream.
- [x] `src/api/src/scales/testing/fake-scale-server.ts` - the test double for the device side: a
      real HTTP server on an ephemeral port that answers whatever the test hands it.
- [x] `src/api/src/config/config.ts` - `SCALE_BASE_URL`, read beside `ORGTEX_BASE_URL`.
- [x] `src/api/src/app.ts` - the scale routes are mounted when the scale service is given.
- [x] `src/api/src/main.ts` - the adapter, the stream and the service are built and handed to the
      app; the stream stops when the process shuts down.
- [x] `.env.example` - the two outside base URLs are named.

### Key Decisions

- **The live weight travels as server-sent events.** The chain is one poll of the device plus one
  push to the browser, so the lag is spent once, on the side that faces the scale. Polling from the
  browser would spend it twice — once from the browser to the API and once from the API to the
  device — and would need roughly 12 requests a second per open tab to stay inside 200 ms.
  WebSocket would work but is a two-way channel for a one-way problem, and it would mean a new
  runtime dependency beside the one protocol every other boundary already uses. The cost of SSE is
  recorded rather than hidden: it holds one socket open per open weighing screen, which is
  acceptable for the one-station deployment the unit brief describes.
- **The port is new, so nothing had to be repurposed.** Bolt 014 adds stability, unavailable
  detection and calibration to it **beside** these two methods. The port's own doc comment says so,
  so the next bolt does not have to be told.
- **The adapter never decides.** It translates and it reports. The classification happens in the
  service, through the shared kernel's `classify`, which unit 001 owns. Nothing in this bolt
  reimplements a classification.
- **A tare that did not take effect is a failure, not a success.** The station checks that the
  reading the device took after the tare is actually zero. If it is not, the command raises
  `SCALE_TARE_NOT_APPLIED` rather than telling the operator the weighing has been reset when it
  has not. This is the honest version of "the next reading is zero".
- **The out-of-order rule has one home.** The stream holds the latest reading by timestamp and
  drops anything older. A reading that carries the same timestamp but a different value is dropped
  too, because a device cannot have produced two different readings at the same instant and the
  station must not guess which one is real.
- **The reading's own scale id is checked against the scale that was asked.** A reading that belongs
  to another scale never reaches a subscriber, so a stream for one scale can never carry another's
  readings. The scale the reading belongs to is the one the request asked for; a device that also
  names the scale in the body must name the same one.
- **A net weight may be negative.** After a tare, a scale holding less than the tare weighs negative.
  That is a real reading and not a broken one, so the adapter accepts it. The gross weight and the
  tare may not be negative, because nothing is on the scale and a tare cannot be below zero.
  A negative net gets no verdict: the shared kernel's quantity is zero or more by definition, so the
  station shows the number and leaves the verdict empty rather than inventing one the kernel would
  refuse.
- **The GET routes carry their target in the query string; the POST route carries it in the body.**
  The browser's `EventSource` cannot send a body, and a GET with a body is not something every
  client sends. The scale in the path is the scale the reading came from: the query's own scale id
  is not consulted, so a caller cannot classify a reading against another scale's resolution.
- **The tare does not touch the container's recorded tare.** That is unit 003's business, and this
  bolt never reaches for it.
- **Tare is not an auditable event.** The audit kinds are `OVERRIDE`, `ABANDON`, `REPRINT` and
  `CALIBRATION_BLOCK`; a re-tare is none of them, so no audit record was added.
- **The port carries a tare's result as a value, not as an exception.** A tare that fails because
  the scale is unreachable is a typed error; a tare that succeeded is a value with the reading the
  device took.

### Deviations from Plan

- **The plan named a single context reader for the routes; there are two.** The weighing context is
  read from the body for the POST route and from the query string for the GET routes. The reason is
  recorded above: the browser's `EventSource` sends no body.
- **The plan did not name the query parameter names.** They are `target`, `tolerance`, `capacity`,
  `resolution` and `displayDecimals`, and they match the body's field names, so the two routes read
  alike. A later bolt that drives the UI from the browser must match these.
- **The plan said the port would carry two calls; it carries three.** `listScales` was added
  because a stream needs to know which scale it is streaming, and the unit brief lists "list scales"
  as part of the adapter's scope. It is a third method on a new port, so nothing was repurposed.

### The Live Check Against the Running Dummy

The adapter was run against the running Dummy OrgaTEX on port 4110, not only against the fake
server, and the live check found two things the fake server could not have shown because the double
had been built from the adapter's own idea of the wire format:

1. **The device's reading carries no scale id.** The dummy answers `GET /api/scales/:scaleId/weight`
   with the weight, the tare, the stable flag and the timestamp — the scale is named by the path, not
   by the body. The adapter had been requiring a scale id in the body and would have refused every
   reading the real device serves. The scale id now comes from the request, and a device that does
   name the scale in the body must name the same one.
2. **A net weight can be negative.** After a tare of 94 000 mg, the dummy's dispense scenario walks
   the gross weight up from zero, so the net weight is negative for most of the pour. The adapter
   had been refusing every negative weight; it now refuses a negative gross or tare and accepts a
   negative net.

Both are fixed, and both are covered by tests. The live check then confirmed the whole chain: the
stream followed the pour from -11 700 mg up to zero, and the largest lag it reported was 6 ms.

### Dependencies Added

None. The stream uses the platform's `setInterval`; the adapter uses the platform's `fetch`. No
package was installed.

### Developer Notes

- **`ScalePort` is the file bolt 014 will widen.** It must add its methods beside `getWeight` and
  `tare`, not change what those two mean.
- **`SCALE_BASE_URL` defaults to the dummy's address.** A real scale gets its own address and only
  `scale-client.ts` changes.
- **The stream polls every 50 ms by default** and pushes each reading as it arrives. The dummy
  moves every 34 ms, so the station reads a little faster than the device changes, which is the
  right way round for a bound.
- **The stream's clock and timer are injected.** That is what makes the 200 ms bound testable
  without waiting for real time, and it is the pattern a later bolt should follow for its own
  timing.
- **`main.ts` stops the stream when the process shuts down**, so a restart does not leave a poll
  running against a device that is no longer there.
- **The event stream reports the device's failure as an `error` event, not a broken connection.** The
  browser can show "scale unavailable" and keep the stream open; bolt 014 owns the detection rule
  that decides *when* a scale counts as unavailable, and this bolt does not pre-empt it.
