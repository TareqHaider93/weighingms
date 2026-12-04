---
stage: plan
bolt: 016-ticket-and-printing
created: 2026-12-04T00:00:00Z
---

## Implementation Plan: ticket-and-printing (bolt 016: the weighing ticket and the printer)

### Objective

The first bolt that produces a WeighingMS-side ticket. Bolt 009 built the dummy printer and fixed the
shape of the request it accepts; nothing on the WeighingMS side builds that request yet. This bolt
closes the gap in three steps: build the ticket's data from a batch summary, send it to the printer
through a port, and reprint a ticket that was lost.

The rule the whole bolt obeys: **a printer fault never blocks a completed batch.** The batch is
weighed whatever the printer does. A failed print is a failed *print*, not a failed batch, and the
operator presses Print again when the printer comes back.

Workbook Step 27 (ticket generation) lands here.

### Stories in Scope

- **001-build-weighing-ticket** (Must), FR-35: the ticket lists the batch, the order, the machine,
  the shade, the date, the operator and the five components with their target and actual; a batch
  with an override is not labelled "ALL WITHIN TOLERANCE"; the ticket carries a barcode of the batch
  id.
- **002-print-ticket-with-retry** (Must), FR-35 and FR-36: Print sends the ticket to the printer and
  shows PRINTED; an unreachable printer leaves the batch WEIGHED and shows the failure; pressing
  Print again prints once the printer is back; a double press is one print job.
- **003-reprint-ticket** (Should), FR-37: a reprint carries "REPRINT"; a completed reprint leaves a
  REPRINT audit event.

### Deliverables

**`src/api/src/tickets/`** (new folder inside the API workspace)

The station's side of the printing boundary, where the rules live.

- `ticket-types.ts` — the station's own ticket types: `TicketQuantity` (exact text and a unit),
  `TicketComponent`, `Ticket` (the ticket as the station holds it), `TicketSummary` (the plain
  summary the builder takes) and `PrintJobState`.
- `ticket-builder.ts` — the builder: a pure function from a summary to a ticket.
- `ticket-status-line.ts` — the status line rule, kept apart so it can be read and tested on its own.
- `print-job-repository.ts` — the storage boundary for the print jobs.
- `print-job-service.ts` — the business logic: print, retry, reprint, and the audit event.
- `ticket-routes.ts` — the routes the operator's UI drives.
- `testing/in-memory-print-job-repository.ts` — the test double, and the store the running API uses.

**`src/api/src/printer/`** (new folder inside the API workspace)

The adapter. It speaks the dummy printer's wire format and nothing else does.

- `printer-port.ts` — the port the station codes against.
- `printer-types.ts` — the adapter's business types: the ticket it sends and the answer it gets back.
- `printer-errors.ts` — the adapter's typed failures: `PRINTER_UNAVAILABLE` (503) and
  `PRINTER_RESPONSE_INVALID` (502).
- `printer-client.ts` — the HTTP client that talks to the dummy printer.
- `testing/fake-printer-server.ts` — the fake server test double, in the shape of
  `fake-orgatex-server.ts`.

**`src/api/src/app.ts`, `main.ts`, `config/config.ts`** (modified): the printer base URL is read
from the environment, the routes are mounted when the service is given, and `main.ts` builds the
service and hands it to the app.

**`src/api/dummy-services/printer/ticket-request.ts`, `ticket-renderer.ts`** (modified): widened
additively, so the ticket can carry a barcode and a reprint marker. Nothing existing changes meaning.

No new packages.

### The Dummy's Contract Is Widened, Additively

Bolt 009 invented `TicketRequest` and its parser. Every field it has today is **required**, and the
parser throws `DummyError(400, "INVALID_TICKET", ...)` for a missing one. Bolt 016 needs two things
that the contract has no room for: a **barcode** and a **reprint marker**.

Both are added as **optional** fields, and the parser tolerates their absence:

- `barcode?: string` — the barcode the ticket carries. The dummy's renderer already prints
  `[BARCODE] ${batchId}`, so the barcode's *value* is the batch id; the field exists so the request
  states the barcode explicitly rather than the renderer inventing it.
- `isReprint?: boolean` — whether this print is a reprint. The renderer adds the "REPRINT" marker
  line when it is true.

**What is not changing:** every existing field keeps its name, its type, its meaning and its
requiredness. `parseTicketRequest` still answers a 400 for a ticket that is missing one of them.
The existing printer tests keep passing untouched.

**Why the reprint marker is a flag and not a status line:** the status line carries the *weighing*
outcome ("ALL WITHIN TOLERANCE", or the override). The reprint marker says something else
altogether — that this copy is a replacement. Putting both in one line would mean a reprint of a
batch with an override could show neither.

### The Barcode

Story 001 says the ticket "carries a barcode of the batch id". The barcode's **value** is the batch
id. It is carried in the ticket's own data as a field of the ticket, `barcode`, and it travels to
the printer as the optional `barcode` field of the request.

The station keeps the barcode on its side as well as the printer's, so the ticket panel in unit 011
can show it without asking the printer.

The barcode is **not** a symbology-encoded string. Nothing in the spec says which symbology, and
inventing a code 39 encoder here would be inventing a label format (UQ-5 already says the label
content is invented for training). The barcode *is* the batch id, and the printed ticket shows it as
such.

### The Status Line

"ALL WITHIN TOLERANCE" is the normal line. The rule is:

- No override → `ALL WITHIN TOLERANCE`.
- An override → the line names the override. It is never "ALL WITHIN TOLERANCE", because that line
  would be a lie about a batch that was accepted on a supervisor's judgement rather than on its
  weight.

The summary carries the override as an optional `override` field: the reason text and who
authorised it. The builder turns it into the status line:

```
OVERRIDE: <reason>
```

The full authorisation detail (who, when) travels in the ticket's data, so the ticket panel can
show it, but the printed line stays short enough for a label.

### The Ticket Builder

The builder is a **pure function** from a plain summary to a ticket. It takes no session, no
aggregate and no clock — the summary carries the date. That is the unit brief's "takes a plain
summary object" and it keeps the builder trivially testable.

The summary is what unit 009's completion flow will produce. It is deliberately plain:

- the batch fields (batch id, order number, machine, shade, date, operator name),
- the components (name, target, actual),
- the optional override,
- the batch's own status, so a reprint of a PENDING write-back batch shows "PENDING".

The builder's other jobs:

- **Quantities.** A target or actual is whole milligrams in, and exact decimal text plus a unit out.
  The unit follows the component's kind, exactly as the OrgaTEX adapter does it: dyes in grams,
  auxiliaries in kilograms. The text never carries more detail than a milligram. The shared kernel's
  quantity helpers do the conversion; the builder does not reimplement any of it.
- **Long names.** A component whose name is too long for the label is truncated for display, and the
  full name stays in the data. The truncation limit is a named constant.

### The Printer Port and Its Errors

The port is modelled on the OrgaTEX one, and it is a **separate port** with its own file: the
printer is a different outside system with a different wire format, and a port that can speak to
two systems would have to carry both of their vocabularies.

```ts
export interface PrinterPort {
  print(ticket: TicketRequest): Promise<PrinterPrintResult>;
}
```

Two typed failures, exactly as the OrgaTEX adapter has them:

- `PRINTER_UNAVAILABLE` (503) — the printer could not be reached or did not answer in time. This is
  the "printer is unavailable" case of FR-36, and it is distinguishable from every other failure.
- `PRINTER_RESPONSE_INVALID` (502) — the printer answered, but the answer could not be used.

The adapter translates and reports; it never decides what a failure means for the batch.

### The Print Job Store

"Printer response is stored with the batch." The print job is the record of the attempt: the batch
it belongs to, the state (`PRINTED` or `FAILED`), the printer's answer, the time, the idempotency
key and whether it was a reprint.

It sits behind an interface, `PrintJobRepository`, with an in-memory implementation in this bolt
and the Prisma one to follow, exactly as the pending write-back store did in bolt 012.

### The Double Press → One Print Job

The double press is handled with an **idempotency key**, and the key derivation is **reused** from
bolt 012's `writeback/idempotency-key.ts` rather than written a second time. That module already
derives a versioned digest from the session and the batch id; the printer needs exactly the same
thing — the same completion printed twice is one print job — so the same derivation is used.

The key is the **job's identity**. Before the printer is called, the store is asked whether a job
with that key already exists:

- It exists and is `PRINTED` → the existing job is returned. The printer is not called again.
- It exists and is `FAILED` → the job is retried: the same job is printed again under the same key.
- It does not exist → a new job is created and printed.

That is what makes the double press one print job rather than two.

### Reprint and the Audit Event

A reprint is a **new print job** with a different key, so it is visibly a second print and not a
repeat of the first. Its ticket carries the reprint marker, so the label says "REPRINT".

When the reprint completes, a `REPRINT` audit event is stored. `AUDIT_EVENT_TYPES` already contains
`"REPRINT"`, so no new event type is invented. The detail carries the batch and the job, and never
anything whose key looks like a PIN or a token — the audit service refuses such a detail.

The audit event is written **before** the reprint is reported as done, because the audit service
fails with 503 when the event cannot be written, and an action must never happen without its event.

### UQ-11: Who May Reprint

The story leaves this open. The decision this bolt makes: **any signed-in operator may reprint.**

The reasoning:

- A reprint replaces a *lost* ticket. The ticket carries no value the operator could steal and no
  authority it could misuse; the batch is already weighed and already recorded in OrgaTEX.
- A reprint leaves a `REPRINT` audit event, so the action is never silent. The trail is the
  control, not the role.
- The supervisor authoriser exists at `auth/supervisor-authorization.ts` but is deliberately not
  wired into `app.ts`: it belongs to unit 009's override flow, where a supervisor's judgement
  changes a *weighing*. A reprint changes nothing.
- Requiring a supervisor PIN would put a second badge and PIN entry in front of the operator on the
  most common recovery path, which is the opposite of what the story is for.

This is a decision made where the story was silent, and it is recorded here so a reviewer can
overturn it. If the plant wants supervisor-only reprints, the change is one `requireRole` call in
the route — the reprint path itself does not change.

### The Reprint of a PENDING Batch

The story's edge case: a reprint of a batch whose write-back is still PENDING is allowed, and shows
the PENDING status. The batch's status travels in the summary, and the status line names it. A
PENDING batch is not a failed batch, so there is nothing to refuse.

### Acceptance Criteria

- [ ] A completed B-24187 ticket lists the batch, order, machine, shade, date, operator and five
      components with target and actual
- [ ] The quantities keep their exact decimal text and their unit
- [ ] A batch with an override is not labelled "ALL WITHIN TOLERANCE" and the line shows the override
- [ ] The ticket carries a barcode of the batch id
- [ ] A component with a very long name is truncated for display and the full name is kept in the data
- [ ] Print sends the ticket to the printer and PRINTED is shown
- [ ] An unreachable printer leaves the batch WEIGHED and shows the failure
- [ ] Pressing Print again once the printer is back prints
- [ ] A double press is one print job
- [ ] A reprint carries "REPRINT"
- [ ] A completed reprint leaves a REPRINT audit event
- [ ] A reprint of a PENDING write-back batch is allowed and shows the PENDING status
- [ ] The dummy's existing ticket contract and tests are untouched
- [ ] Unit tests for the builder and the status line; adapter tests with fault injection
- [ ] Type check, lint and format clean

### Technical Approach

- **Test-first.** The builder, the status line and the print service are business logic, and their
  tests are written before the code. The adapter gets tests against the fake server, with fault
  injection for the failure paths.
- **The adapter never decides.** It translates the ticket into the wire format, sends it and
  reports the answer. It does not know what a failed print means for the batch.
- **The service decides, and it is forgiving.** A printer failure is caught, recorded as a `FAILED`
  job and reported as a result. It is not raised to the caller, because the operator's batch is
  already weighed. The one thing that is raised is a request that cannot be honoured at all.
- **No floating point.** Every quantity is whole milligrams until it leaves the process as text.
- **The rendering stays in the dummy.** The WeighingMS side builds the data; the printer renders it.

### Commands That Need Your Approval

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A live run against the dummy printer**: asked at the time; no database or Docker is needed.

### Risks and Open Points

- The dummy's ticket contract is bolt 009's invention, not a spec artifact. This bolt widens it
  additively. A later bolt that needs a third optional field must widen it the same way, beside the
  existing ones and never in place of them.
- The print job store is in memory in this bolt. A station that restarts loses the record of what
  was printed. The interface is in place for the Prisma store; this is a real gap and is recorded
  here rather than hidden.
- The printer's base URL is a configuration value, not a port, because the real printer is not on
  this machine. It defaults to the dummy's address.
- The unit 011 UI bolt will code against the routes and the port this bolt invents. The names are
  recorded in the implementation walkthrough so that bolt can match them.

### Out of Scope

When to print (unit 009 triggers it), the ticket panel and the completion screen (unit 011), the
reprint history screen (the story says so), the real label design (UQ-5), the durable Prisma store
for the print jobs, and automatic retry scheduling — the operator presses Print again.
