---
stage: test
bolt: 009-dummy-services
created: 2026-12-04T10:15:00Z
---

## Test Report: Dummy Scanner and Dummy Printer

### Summary

- **Tests**: 714/714 passed (50 test files, of which 7 are new and 2 are extended)
- **Coverage**: the new scanner module at 100% statements, branches, functions and lines; the new
  printer module at 97.5% statements and 92.3% branches; the whole `dummy-services` module at 96.36%
  statements, 95.45% branches and 100% functions
- **Checks**: `pnpm -r typecheck`, `pnpm test`, `pnpm lint` and `pnpm format:check` all clean
- **Live run**: the scanner and the printer were exercised against a running dummy services process
  on port 4100, with the four scan types, an unknown code, a full ticket post and a ticket post with
  a missing field

### Test Files

- [x] `src/api/dummy-services/scanner/scan-event.test.ts` - the reading of a scan trigger: the four
      scan types are accepted, an unknown type and a missing or blank code are refused, and the code
      is kept exactly as it was scanned.
- [x] `src/api/dummy-services/scanner/scan-store.test.ts` - the delivered events: the event carries
      the type and the code, the events keep their order, the numbering is sequential, the store
      keeps only the newest events once the cap is reached, and the reset forgets everything.
- [x] `src/api/dummy-services/scanner/scanner-routes.test.ts` - the scanner endpoints: a scan of each
      of the four types delivers an event, an unknown code is delivered, the events come back in
      order, and a refused trigger delivers nothing.
- [x] `src/api/dummy-services/printer/ticket-request.test.ts` - the reading of a ticket post: a
      complete ticket is read, the exact text of a quantity is kept, and each missing field is
      refused with a 400.
- [x] `src/api/dummy-services/printer/ticket-renderer.test.ts` - the rendering of a ticket: the
      heading, the batch fields in the prototype's order, one line per component with its target and
      actual quantity, the header row, the status line, the barcode and the batch id, and the same
      ticket always rendering to the same text.
- [x] `src/api/dummy-services/printer/print-store.test.ts` - the print jobs: the status, the
      rendered ticket, the order, the lookup by id and the reset.
- [x] `src/api/dummy-services/printer/printer-routes.test.ts` - the printer endpoints: a posted
      ticket returns the rendered ticket and `PRINTED`, a ticket with a missing field is a 400 and
      prints nothing, the printed jobs can be listed and read back.
- [x] `src/api/dummy-services/app.test.ts` - extended: the reset now also clears the scanner events
      and the printed tickets.
- [x] `src/api/dummy-services/state.test.ts` - extended: the state starts with no events and no
      printed tickets, and the reset clears them.

### Acceptance Criteria Validation

- ✅ **A scan of each of the four types delivers an event with the type and the code**: covered by
      `scan-event.test.ts` (the four types are accepted) and `scanner-routes.test.ts` (each of the
      four returns an event carrying its type and its code). Verified live as well.
- ✅ **An unknown code delivers an event and the consumer handles it as unknown**: covered by
      `scan-event.test.ts` (an unknown code is a valid scan) and `scanner-routes.test.ts` (the event
      is delivered and shows up in the event list). The dummy never rejects a code; the consumer
      resolves it. Verified live with the badge code `OP-99999`.
- ✅ **A posted ticket returns a rendered ticket and a `PRINTED` status**: covered by
      `ticket-renderer.test.ts` (the rendering) and `printer-routes.test.ts` (the response carries
      `status: "PRINTED"` and the rendered text). Verified live.
- ✅ **A ticket posted with missing fields is a 400**: covered by `ticket-request.test.ts` (each
      missing field) and `printer-routes.test.ts` (the endpoint answers 400 in the dummy's error
      format and prints nothing). Verified live.
- ✅ **The scan-type handling is unit tested**: `scan-event.test.ts` and `scan-store.test.ts`.
- ✅ **The ticket rendering is unit tested, not only checked through the API**:
      `ticket-renderer.test.ts` covers the rendering directly.
- ✅ **Two scans in quick succession are delivered in order**: covered by `scan-store.test.ts` and
      `scanner-routes.test.ts`.
- ✅ **The reset clears the scanner events and the printed tickets**: covered by `app.test.ts` and
      `state.test.ts`.

### Issues Found

None in the new code. Two pre-existing test files needed adjusting because the dummy state grew a
`devices` part: `app.test.ts` built a partial `DummyState` by hand, and it now carries the devices
too. That is a test fixture following the state, not a defect in the product.

The known flaky auth-log test (a random UUID request id can contain the PIN digits) did not fail in
any of the four full runs made for this bolt. It was not touched.

### Notes

- The rendering was checked against the prototype's ticket in
  `docs/customize-weighing-station.html` (L590-610). The printed ticket carries the same fields in
  the same order and shows the same values for the B-24187 scenario.
- The coverage figures come from running the `api` project over the `dummy-services` folder alone.
  Running the whole `api` project with coverage pulls in the Prisma-backed modules that need the
  Docker MongoDB replica set, which is outside this bolt.
- The printer's read-back endpoints (`GET /api/tickets`, `GET /api/tickets/:jobId`) are a proposed
  addition (UQ-9). Bolt 010's simulator panel can use them to show what was printed; bolt 015 and
  bolt 016 should treat the whole scanner and printer contract as provisional.
