---
stage: implement
bolt: 016-ticket-and-printing
created: 2026-12-04T00:00:00Z
---

## Implementation Walkthrough: ticket-and-printing (bolt 016: the weighing ticket and the printer)

### Summary

The first bolt that produces a WeighingMS-side ticket. The station can now build a weighing ticket
from a plain batch summary, send it to a printer through a port of its own, keep the printer's answer
with the batch, retry a print that failed, and print a marked replacement for a ticket that was lost.
The rule the whole bolt obeys is that a printer fault never blocks a completed batch: a failed print
is a failed *print*, recorded and reported, and the operator presses Print again when the printer is
back.

### Structure Overview

The bolt has two halves, and the boundary between them is the printer port.

On the outside, `src/api/src/printer/` holds the adapter. It speaks the dummy printer's wire format
and nothing else does. It is a port of its own, beside the OrgaTEX one, because the printer is a
different outside system with a different wire format.

On the inside, `src/api/src/tickets/` holds the station's rules. It knows about the summary, the
ticket, the status line, the print job and the reprint, and it knows nothing about HTTP, headers or
status codes. It depends on the adapter through the port and on the print job store through an
interface, so both can be replaced without touching the rules.

The rendering stays in the dummy printer. The WeighingMS side builds the *data*; the printer turns
it into the label.

### Completed Work

- [x] `src/api/src/printer/printer-port.ts` - the port the station codes against: one call, `print`,
      with the printer's business types and no wire format.
- [x] `src/api/src/printer/printer-types.ts` - the adapter's business types: the ticket with its
      quantities in whole milligrams, and the answer the printer gives back.
- [x] `src/api/src/printer/printer-errors.ts` - the adapter's typed failures: `PRINTER_UNAVAILABLE`
      (503) and `PRINTER_RESPONSE_INVALID` (502).
- [x] `src/api/src/printer/printer-client.ts` - the HTTP client that talks to the dummy printer: it
      translates the ticket into the wire format, sends it, and translates the answer.
- [x] `src/api/src/printer/testing/fake-printer-server.ts` - the fake printer the adapter is tested
      against, in the shape of the fake OrgaTEX server, with the received bodies kept.
- [x] `src/api/src/tickets/ticket-types.ts` - the station's own ticket types: the plain summary the
      ticket is built from, the ticket, the override, the print job and its state.
- [x] `src/api/src/tickets/ticket-status-line.ts` - the status line rule on its own: the plain
      tolerance line, and the line that names an override.
- [x] `src/api/src/tickets/ticket-builder.ts` - the builder: a pure function from a summary to a
      ticket, the quantity text, the truncation of long names, the barcode and the reprint.
- [x] `src/api/src/tickets/print-job-repository.ts` - the storage boundary for the print jobs.
- [x] `src/api/src/tickets/testing/in-memory-print-job-repository.ts` - the in-memory implementation
      of that boundary, used by the tests and by the running API.
- [x] `src/api/src/tickets/print-job-service.ts` - the business logic: printing, retrying, reprinting
      and the audit event.
- [x] `src/api/src/tickets/ticket-routes.ts` - the routes the operator's UI drives.
- [x] `src/api/src/writeback/idempotency-key.ts` - the print and reprint key derivations, added
      beside the consumption one.
- [x] `src/api/src/config/config.ts` - the printer's base URL is read from the environment.
- [x] `src/api/src/app.ts` - the ticket routes are mounted when the service is given.
- [x] `src/api/src/main.ts` - the printer adapter and the print job service are built and handed to
      the app.
- [x] `src/api/dummy-services/printer/ticket-request.ts` - the ticket request was widened with the
      barcode and the reprint flag, both optional.
- [x] `src/api/dummy-services/printer/ticket-renderer.ts` - the renderer prints the barcode the ticket
      carries and marks a reprint on the heading.

### Key Decisions

- **The printer has a port of its own.** `PrinterPort` lives beside `OrgatexPort` rather than beside
  it in the same file. The printer is a different outside system with a different wire format, and a
  port that could speak to both would have to carry both of their vocabularies.
- **The dummy's contract was widened, not changed.** `barcode` and `isReprint` were added as
  *optional* fields of `TicketRequest`, and the parser tolerates their absence. Every field that
  existed before keeps its name, its type, its meaning and its requiredness, so bolt 009's printer
  tests pass untouched and a ticket that was written before the barcode existed still prints.
- **The barcode is the batch id.** The story says the ticket carries a barcode of the batch id, and
  the barcode's value is the batch id. It is not a symbology-encoded string: nothing in the spec says
  which symbology, and inventing a code 39 encoder would be inventing a label format, which UQ-5
  already says is invented for training.
- **The override is a field of the summary, and the status line is built from it.** The summary
  carries an optional `override` with the reason and the authoriser. Without one the line is
  "ALL WITHIN TOLERANCE"; with one the line is "OVERRIDE: <reason>" and never the plain line, because
  that line would be a lie about a batch that was accepted on a judgement rather than on its weight.
- **The reprint marker is a flag, not a status line.** The status line carries the weighing outcome;
  the reprint marker says the copy is a replacement. Putting both in one line would mean a reprint of
  a batch with an override could show neither. The marker is a separate optional field on the request
  and is rendered on the ticket's heading.
- **The idempotency key was reused, not rewritten.** `printIdempotencyKeyFor` was added to bolt 012's
  `idempotency-key.ts` beside the consumption key, because the rule is the same one: the same
  completion printed twice is one print job. A reprint is deliberately a *second* job, so it has its
  own derivation with the attempt number in it.
- **A failed print is a result, not an exception.** The print service catches the failure, records a
  FAILED job and answers FAILED. The operator's batch is already weighed, so a printer fault must not
  stop it. The one thing that is raised is a request that cannot be honoured at all — a retry or a
  reprint of a batch that has no print job.
- **The print job carries the summary it was built from.** A retry and a reprint rebuild the ticket
  from the job, so the caller does not have to produce the summary again and the two always print
  the same ticket.
- **Any signed-in operator may reprint (UQ-11).** The reasoning is in the plan: a reprint replaces a
  lost ticket, it carries no authority and no value, it leaves a REPRINT audit event, and the
  supervisor authoriser belongs to unit 009's override flow where a judgement changes a *weighing*.
  The audit trail is the control, not the role. If the plant wants supervisor-only reprints, the
  change is one `requireRole` call in the route.
- **The audit event is written only when the reprint actually printed.** A reprint that failed has
  nothing to account for yet, and the failed job is the record of the attempt.
- **The port's failures are distinguishable.** `PRINTER_UNAVAILABLE` is the printer being down, which
  is a temporary fault the operator can retry; `PRINTER_RESPONSE_INVALID` is an answer that could not
  be used. FR-36 is about the first one.

### Deviations from Plan

- **The component name limit is 24, not 16.** The plan did not give a number. The dummy's renderer
  pads the component column to 16 but does not cut a long name, and the real component names the
  dummy's own recipe seeds use ("Remazol Brill. Blue RSPL") are 22 characters. A limit of 16 would
  have truncated every real name. The limit is now wide enough for the real names and still cuts a
  runaway one; the full name always stays in the ticket's data.
- **The override reason limit is 64.** The plan did not give a number either. The line stays short
  enough for a label and the full reason stays in the ticket's data.
- **The reprint key lives in the write-back's module.** The plan said to reuse bolt 012's key module
  rather than write a second one, and that is what happened: `printIdempotencyKeyFor` and
  `reprintIdempotencyKeyFor` were added to `writeback/idempotency-key.ts` beside the consumption key.
  It is worth noting for the reader that the module now lives under `writeback/` but serves the
  printer too; a later bolt may want to move it to a shared place, but moving it now would have
  edited bolt 012's file and its tests for no gain.
- **The ticket's quantities are read back into milligrams at the boundary.** The ticket holds exact
  decimal text, and the adapter is given milligrams. The conversion is one parse and one rounding, so
  the adapter gets the same milligrams the weighing produced.

### Dependencies Added

None. The key is hashed with the platform's `node:crypto`; the store is a plain map. No package was
installed.

### Developer Notes

- **The routes the UI bolt will code against.** `POST /tickets/print` takes the plain summary in the
  body and answers the print result. `POST /tickets/:batchId/retry` and
  `POST /tickets/:batchId/reprint` take no body and answer the same shape.
  `GET /tickets/:batchId` answers the batch's print jobs.
- **The print result's shape.** It carries the batch, the state, the idempotency key, whether it is
  a reprint, the printer's job id and the time when it printed, the failure reason when it failed, and
  the ticket as it was sent.
- **The summary the print route takes.** The batch fields, the components with their
  `targetMg` and `actualMg` in whole milligrams and their `kind`, and optionally the `override` and
  the `batchStatus`.
- **`main.ts` uses the in-memory print job store.** When the durable store arrives, only that one line
  changes, exactly as with the pending write-back store.
- **The printer's base URL is a configuration value, not a port.** The real printer is not on this
  machine. It is `PRINTER_BASE_URL` and defaults to the dummy's address.
- **The dummy's ticket request now has two optional fields.** A later bolt that needs a third one
  must widen it the same way: add the field beside the existing ones, make it optional, and have the
  parser tolerate its absence.
- **The label's column widths are the dummy's, not ours.** The WeighingMS side truncates a long name
  to 24 characters; the dummy's renderer pads to 16 and lets a longer name overflow. The two are
  independent, and the dummy is where the rendering lives.
