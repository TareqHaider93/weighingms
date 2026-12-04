---
stage: implement
bolt: 009-dummy-services
created: 2026-12-04T09:50:00Z
---

## Implementation Walkthrough: Dummy Scanner and Dummy Printer

### Summary

The dummy services gained a scanner and a printer, both inside the existing dummy Express app and
both speaking the dummy's own error format. The scanner keeps the scans it delivered in an ordered
in-memory event store and hands them back over HTTP, so a consumer can read them and decide what
each code means. The printer renders a posted weighing ticket into deterministic plain text and
answers with the rendered ticket and a `PRINTED` status.

### Structure Overview

Two new subfolders sit beside `orgatex/`, each with the same shape the OrgaTEX folder uses: a
domain module that holds the logic, a store that holds the state, a routes module that mounts
under `/api`, and a test file beside each module.

- `scanner/` — the scan types and the trigger parsing, the event store, and the two routes.
- `printer/` — the ticket request parsing, the ticket rendering, the print job store, and the
  three routes.

`state.ts` grows a `devices` part that holds the scanner store and the printer store, next to the
existing `orgatex` part. `app.ts` mounts the two new routers under `/api`, after the OrgaTEX router.

### Completed Work

- [x] `src/api/dummy-services/scanner/scan-event.ts` - the four scan types and the reading of a
      scan trigger: the type of label and the code that was read.
- [x] `src/api/dummy-services/scanner/scan-store.ts` - the delivered scan events, held in the order
      they arrived, with a cap on how many are kept.
- [x] `src/api/dummy-services/scanner/scanner-routes.ts` - the two scanner routes: trigger a scan and
      read the delivered events.
- [x] `src/api/dummy-services/printer/ticket-request.ts` - the reading of a ticket post: the batch
      fields, the components with their target and actual quantity, and the refusal of a ticket with
      a missing field.
- [x] `src/api/dummy-services/printer/ticket-renderer.ts` - the rendering of a ticket as plain text,
      in the field order of the prototype's ticket.
- [x] `src/api/dummy-services/printer/print-store.ts` - the print jobs the dummy printer produced,
      each with its `PRINTED` status and its rendered ticket.
- [x] `src/api/dummy-services/printer/printer-routes.ts` - the printer routes: post a ticket, list
      the printed jobs, read one printed job.
- [x] `src/api/dummy-services/state.ts` - the `devices` part of the dummy state, holding the
      scanner and the printer, cleared by the reset.
- [x] `src/api/dummy-services/app.ts` - the two new routers, mounted under `/api`.

### Key Decisions

- **The scanner keeps an ordered event store**: the story needs the events to be readable by a
  consumer, and a callback would deliver them but lose them. A store matches the house style of
  the dummy services and gives the same "read what happened" shape a real device would have.
- **The dummy never judges a code**: the scan type comes from the trigger, and the code is
  delivered exactly as it was read. The dummy knows nothing about batches, dyestuffs, operators or
  containers, so it cannot say whether a code is known — and the story says the consumer handles an
  unknown code. The dummy stays a faithful delivery device.
- **The rendering is a pure function**: the ticket text is derived from the posted ticket alone, so
  it is deterministic and can be unit-tested without the HTTP layer. The quantities keep their exact
  decimal text: formatting a quantity is the WeighingMS API's job, not the printer's.
- **The printer keeps its print jobs**: the simulator panel of bolt 010 needs to show what was
  printed, and the read-back distinguishes a second press of Print from the first.
- **The ticket layout follows the prototype**: the field order and the labels come from the
  prototype's ticket, so the printed ticket and the on-screen ticket agree.

### Deviations from Plan

None. The plan's deliverables, technical approach and test plan are all in place.

### Dependencies Added

None. No new package: the scanner and the printer use the Express, pino and Vitest packages the
dummy services already had.

### Developer Notes

- The scanner contract and the printer's read-back are **training contracts (UQ-9)**, not claims
  about the real systems. Bolt 015 (device integration) and bolt 016 (ticket and printing) must
  treat them as provisional.
- `POST /api/admin/reset` is at `/admin/reset`; it clears the scanner events and the printed
  tickets along with the OrgaTEX state.
- The ticket's quantity unit is free text on the wire, because the printer prints what it is given.
  The WeighingMS API builds the ticket, so the unit is already settled before the post.
- The scanner keeps the newest 200 events. A long demo run cannot grow the store without limit.
