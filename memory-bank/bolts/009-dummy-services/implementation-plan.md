---
stage: plan
bolt: 009-dummy-services
created: 2026-12-04T09:05:00Z
---

## Implementation Plan: Dummy Scanner and Dummy Printer

### Objective

Deliver story `006-dummy-scanner-and-printer` of unit `004-dummy-services`: a dummy scanner that
delivers the four scan types as events, and a dummy printer that renders a weighing ticket and
reports a `PRINTED` status. Both live in the existing dummy-services Express app, beside the
dummy OrgaTEX, and both speak the dummy's own error format.

### Deliverables

- `src/api/dummy-services/scanner/` — the dummy scanner: the four scan types, the event shape, the
  event store and the routes that trigger a scan and read the delivered events.
- `src/api/dummy-services/printer/` — the dummy printer: the ticket request parsing, the
  deterministic ticket rendering and the `POST /api/tickets` route.
- The scanner and printer parts of `src/api/dummy-services/state.ts`, so `POST /admin/reset` returns
  the whole dummy to its seed.
- Unit tests for the business logic (scan-type handling, ticket rendering, request parsing) and API
  tests for the endpoints.

### Dependencies

- **Bolt 007 (dummy services skeleton)**: the Express app factory, the shared in-memory state, the
  dummy error format and the `/api` mounting convention all come from there.
- **`@weighingms/shared`**: the kilogram/gram text formatting the ticket uses, so the printed
  quantities match the rest of the product. No new package is added.
- **Story 001 (ticket building) of unit 007**: the ticket content shape. This bolt does not build
  the ticket; it renders whatever the caller posts. The rendering follows the mockup's ticket
  layout (`docs/customize-weighing-station.html`, L590-610) so the two agree on the field set.
- **No external dependency**: the scanner and the printer are in-process and need no database, no
  broker and no new library.

### Technical Approach

#### The scanner: an in-process event store

The scanner delivers *events*. The house style of the dummy services is in-memory state with a
documented reset (`batch-store.ts`, `consumption-store.ts`), and the story needs the events to be
*readable* by a consumer. A callback would deliver events but make them unreadable after the fact;
a queue would be a second mechanism the dummy does not need. So the scanner keeps an **ordered
in-process event store**:

- `POST /api/scanner/scan` triggers a scan and returns the event that was delivered.
- `GET /api/scanner/events` returns the delivered events in the order they arrived, newest last.
- The store holds a bounded number of events (the newest ones), so a long demo run cannot grow
  without limit. The cap is a constant, not configuration, because the dummy has no configuration
  file.

This is the same shape a real keyboard-wedge scanner would have from the app's point of view: the
app asks the device what happened and gets events back in order. Bolt 015 (device integration) polls
or reads this; the adapter treats the contract as provisional (UQ-9).

#### The scan type is a property of the trigger, not of the code

The story is explicit that an unknown code still produces an event and that the *consumer* handles
it as unknown. So the dummy never rejects a code and never decides whether it is known. The four
scan types are what the trigger declares:

- `BATCH_CARD`, `DYESTUFF_BARCODE`, `OPERATOR_BADGE`, `CONTAINER_TAG`.

The trigger body carries the `type` and the `code`. The dummy delivers the event with exactly those
two, plus the event id and the time. It does not look the code up, does not compare it to a seed
list, and does not attach an "isKnown" flag: the dummy has no knowledge of batches, dyestuffs,
operators or containers — that knowledge lives in the WeighingMS API, and inventing it here would
break the unit's boundary rule ("the dummy never imports API business logic").

An unknown code is therefore delivered exactly like a known one. The consumer (bolt 015) resolves
it and reports it as unknown. This matches the story's wording and the device-integration story,
which says the *consumer* reports an error for an unknown code.

The event keeps the raw code as it was scanned, so an unreadable code is delivered faithfully too.

#### The printer: deterministic rendering

`POST /api/tickets` takes the ticket the API built and renders it. The rendering is a pure
function of the posted ticket, so it is fully deterministic and unit-testable:

- The request body is parsed and validated. A ticket with a missing field is a **400** in the
  dummy's error format, matching the story's edge case.
- The renderer produces a plain-text rendering of the ticket: a header, the batch fields, one line
  per component with its target and actual quantity, the status line, the barcode and the batch id.
  The field order and the labels follow the mockup, so the printed ticket looks like the prototype.
- The quantities keep the exact decimal text the caller posted, with their unit. They are never
  turned into numbers and never re-formatted: the dummy printer prints what it is given, and
  formatting is the API's job (unit 007 builds the ticket).
- The response is `{ status: "PRINTED", ticket: <rendered> }`. `PRINTED` is the status the
  unit-007 stories look for.
- The printer keeps the last printed job, so `GET /api/tickets/last` can show what was printed.
  This is not in the story; it is added because the workbook's Step 27 asks for "print / print
  preview" and the simulator panel of bolt 010 needs to show the last print. It is a small,
  additive read-only endpoint.

The printer stores the jobs it printed, so a double press can be told apart from one print in the
same way the consumption store tells a replay from a create.

#### State and reset

`DummyState` grows a `scanner` part and a `printer` part, next to the existing `orgatex` part. The
state's `reset()` clears both, so `POST /admin/reset` returns the whole dummy to its seed and a
test can rely on it.

### Acceptance Criteria

- [ ] A scan of each of the four types delivers an event carrying the type and the code.
- [ ] An unknown code still delivers an event; the dummy does not filter it out.
- [ ] Two scans in quick succession are delivered in order.
- [ ] `POST /api/tickets` with a complete ticket returns the rendered ticket and the status
      `PRINTED`.
- [ ] `POST /api/tickets` with a missing field answers 400 in the dummy's error format and prints
      nothing.
- [ ] The ticket rendering is a deterministic pure function and is covered by unit tests.
- [ ] The scan-type handling is covered by unit tests.
- [ ] `POST /admin/reset` clears the scanner events and the printed tickets.
- [ ] The type check, the test suite, the lint and the format check all pass.

### Test Plan

Written test-first, per the coding standard and the project rule that the plan states the tests
run under the bolt's approval.

- **Unit** (`scanner/scan-event.test.ts`): the four types are accepted; an unknown type is
  refused; the event carries the type and the code unchanged; events keep their order.
- **Unit** (`printer/ticket-renderer.test.ts`): the rendering contains the header, the batch
  fields, one line per component with target and actual, the status line, the barcode and the batch
  id; the same ticket always renders to the same text.
- **Unit** (`printer/ticket-request.test.ts`): a complete ticket is parsed; a missing batch id,
  order number, machine, shade, date, operator, component list or status line is a 400.
- **API** (`scanner/scanner-routes.test.ts`): the scan endpoint returns the delivered event; the
  events endpoint returns them in order; an unknown code is delivered.
- **API** (`printer/printer-routes.test.ts`): `POST /api/tickets` returns the rendered ticket and
  `PRINTED`; a ticket with a missing field is a 400; the printed ticket can be read back.
- **API** (`app.test.ts`): the reset clears the scanner events and the printed tickets.
