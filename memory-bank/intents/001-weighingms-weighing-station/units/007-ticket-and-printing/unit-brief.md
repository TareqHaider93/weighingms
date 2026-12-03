---
unit: 007-ticket-and-printing
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Ticket and Printing

## Purpose
Produce the weighing ticket that travels with the container, print it through the printer adapter, and keep printing from ever blocking a completed batch.

## Scope
### In Scope
- Ticket content from a batch summary: batch, order, machine, shade, date, operator, components with target and actual, overall status line, batch barcode
- Override-aware status line (never "ALL WITHIN TOLERANCE" when an override exists)
- Printer adapter port and training implementation (Dummy Printer)
- Printer-unavailable handling with retry; reprint marked REPRINT with an audit event
### Out of Scope
- When to print (009 triggers it), real label design (UQ-5, invented for training), the dummy (004)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-35 | Ticket generation | Must |
| FR-36 | Printer unavailable | Must |
| FR-37 | Ticket reprint | Should |

Supporting: FR-31 (summary data), FR-43 (REPRINT audit via 002).

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Ticket | Rendered ticket | batch fields, lines (target, actual, result), statusLine, barcode, isReprint |
| PrintJob | A print attempt | ticketId, state (PRINTED, FAILED), printedAt |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| buildTicket | Content from a summary | BatchSummary | Ticket |
| print | Send to the printer | Ticket | PrintJob |
| retryPrint | Print again after failure | PrintJob | PrintJob |
| reprint | Marked reprint | ticketId | Ticket with REPRINT, audit event |

## Story Summary

- **Total Stories**: 3
- **Must Have**: 2
- **Should Have**: 1
- **Could Have**: 0

### Stories

- [ ] **001-build-weighing-ticket**: build weighing ticket - Must - Planned
- [ ] **002-print-ticket-with-retry**: print ticket with retry - Must - Planned
- [ ] **003-reprint-ticket**: reprint ticket - Should - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Quantity formatting |
| 004-dummy-services | Training printer |
### Depended By
009 (completion triggers printing), 011 (ticket screen).
### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| Real ticket printer (future) | Printing | Low; label details unknown (UQ-5) |

## Technical Context
- Location: `src/api` ticket module; takes a plain summary object (no dependency on the session aggregate).
- `POST /api/tickets` on the Dummy Printer (workbook contract).

## Constraints
- Ticket content is invented for training.
- A printer failure never blocks batch completion.

## Success Criteria
### Functional
- [ ] The B-24187 ticket lists five components with target and actual
- [ ] A batch with an override is not labelled "ALL WITHIN TOLERANCE"
- [ ] With the printer down the batch is still WEIGHED; Print succeeds on retry
- [ ] Reprint carries "REPRINT" and logs an audit event
### Non-Functional
- [ ] None specific beyond logging standards
### Quality
- [ ] Ticket builder unit tested first

## Planned Bolts

- **016-ticket-and-printing** (Simple): 001-build-weighing-ticket, 002-print-ticket-with-retry, 003-reprint-ticket. Ticket builder, printer adapter with retry, and reprint.

## Notes
Workbook Step 27 (ticket generation) lands here.
