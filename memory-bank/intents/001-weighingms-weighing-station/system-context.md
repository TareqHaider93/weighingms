---
intent: 001-weighingms-weighing-station
phase: inception
status: context-defined
updated: 2026-12-01T12:43:12Z
---

# WeighingMS Weighing Station - System Context

> Workbook Step 9. Built from the approved Intent and Requirements (decisions D-1 to D-13) and the approved standards. It separates the **real conceptual systems** from their **training-time dummy implementations**. Dummy contracts are **training contracts, not claims about the real OrgaTEX, scale, scanner or printer interfaces**. Contracts marked *Proposed* go beyond what the workbook lists and are finalised at Units (UQ-9).

## System Overview

WeighingMS is the weighing-station application of a dyeing department. It sits between the production system (OrgaTEX), which owns batches and recipes, and the operator, who weighs chemicals by hand. WeighingMS retrieves released batches and their recipes, guides the operator component by component against live scale readings, enforces tolerance, records every confirmed weighing, writes the actual consumption back to OrgaTEX and prints a ticket. It does **not** control dispensing equipment.

For this build none of OrgaTEX, the two scales, the barcode scanner or the ticket printer exists. Each is replaced by a **Dummy service** that behaves like the external integration. The WeighingMS API reaches every external system only through an **adapter interface**, so replacing a dummy with the real system changes one adapter and no business logic.

## Decisions Recorded for This Context

| ID | Decision |
|----|----------|
| SC-1 | **Separate dummy process behind adapters.** The browser talks only to the WeighingMS API. The WeighingMS API calls OrgaTEX, scales, scanner and printer through adapter interfaces. In training the adapters call a separate **Dummy services** process (own port, run by Docker Compose). The workbook's curl tests target the Dummy services directly. |
| SC-2 | **Separate simulator panel.** A small control page served by the Dummy services (own URL) drives the Dummy Scale (dispense, overshoot, reset) and fault injection. The same actions are API calls, so Playwright and curl can drive them. The operator UI contains no demo controls. |

## Actors

| Actor | Type | Description | Uses |
|-------|------|-------------|------|
| **Operator** | Human (primary) | Weighs chemicals on the touch terminal; signs in with badge and PIN | Batch queue, weighing screen, completion and ticket |
| **Supervisor** | Human | Authorises overrides with a fresh PIN and reason; reviews progress and period reports | Override entry, supervisor view, period report |
| Lab/QA, Store, FCI IT | Human (indirect) | Consume weighing records, stock figures, deployment | Not direct users in this build; their needs are met by the stored records and write-back |
| **Demo presenter / tester** | Human or automated (training only) | Drives the Dummy Scale and injects faults to demonstrate every scenario | Simulator panel and simulator API |

The worker who carries the weighed container to the machine is outside the system.

## Systems and Devices: Real Concept versus Training Dummy

| Concept | Role | In production (conceptual) | In this build (training) |
|---------|------|----------------------------|--------------------------|
| **WeighingMS** | System being built | React web app + Express API + MongoDB on the station | Same, built in this project |
| **OrgaTEX** | Upstream and downstream production system: owns batches, recipes, tolerances, dyestuff master; receives consumption | FCI's MES (SETEX) | **Dummy OrgaTEX API** |
| **Precision Scale** | Weighs targets up to 3.000 kg | Scale indicator with continuous output | **Dummy Scale API** (precision instance) |
| **Heavy-Duty Scale** | Weighs targets above 3.000 kg | Scale indicator with continuous output | **Dummy Scale API** (heavy-duty instance) |
| **Barcode scanner** | Batch card, dyestuff barcode, operator badge, container tag | Wireless scanner | **Dummy Scanner** |
| **Ticket printer** | Prints weighing tickets and labels | Label/ticket printer | **Dummy Printer API** |
| **Touch terminal** | Runs the operator UI (15 inch touch, function keys) | Industrial terminal | A browser (the UI is a web app) |
| **Identity** | Operator and supervisor authentication | Badge + PIN in WeighingMS (A-9, UQ-8) | Same, inside WeighingMS |

## Context Diagram: Real Systems (Conceptual)

```mermaid
flowchart LR
    OP([Operator])
    SUP([Supervisor])
    subgraph Station["Weighing station"]
        WMS["WeighingMS<br/>UI + API + database"]
    end
    ORG[("OrgaTEX<br/>batches, recipes,<br/>consumption")]
    PS["Precision Scale"]
    HS["Heavy-Duty Scale"]
    SC["Barcode scanner"]
    PR["Ticket printer"]

    OP -->|"weighs, confirms"| WMS
    SUP -->|"override, reports"| WMS
    ORG -->|"batch queue, recipe"| WMS
    WMS -->|"actual consumption, status"| ORG
    PS -->|"weight readings"| WMS
    HS -->|"weight readings"| WMS
    WMS -->|"tare command"| PS
    WMS -->|"tare command"| HS
    SC -->|"scan events"| WMS
    WMS -->|"ticket"| PR
```

## Context Diagram: This Build (Training)

```mermaid
flowchart LR
    OP([Operator])
    SUP([Supervisor])
    TST([Demo presenter / Playwright])

    subgraph Browser["Touch terminal (browser)"]
        UI["WeighingMS UI<br/>React + Vite"]
    end

    subgraph App["WeighingMS API (Express)"]
        BL["Business logic<br/>domain + application"]
        AD["Adapters<br/>OrgaTEX / Scale / Scanner / Printer"]
        BL --> AD
    end

    DB[("MongoDB<br/>replica set")]

    subgraph Dummy["Dummy services process (training only)"]
        D1["Dummy OrgaTEX"]
        D2["Dummy Scale x2<br/>+ simulator"]
        D3["Dummy Scanner"]
        D4["Dummy Printer"]
        SIM["Simulator panel<br/>+ fault injection"]
    end

    OP --> UI
    SUP --> UI
    UI -->|"WeighingMS API (HTTP)"| BL
    BL --> DB
    AD -->|"OrgaTEX training contract"| D1
    AD -->|"Scale training contract"| D2
    AD -->|"Scanner training contract"| D3
    AD -->|"Printer training contract"| D4
    TST --> SIM
    SIM -.drives.-> D2
    SIM -.injects faults.-> D1
    SIM -.injects faults.-> D3
    SIM -.injects faults.-> D4
```

The dashed arrows exist only in the training build. The adapters are the only place that knows whether the target is dummy or real.

## Data Flows

### Inbound (into WeighingMS)

| From | Data | Format | Validation / handling |
|------|------|--------|----------------------|
| Operator (UI) | Batch selection, component selection, confirm, re-tare, quit, lot and container confirmation, override request | HTTP/JSON to WeighingMS API | Server revalidates every action (eligibility, tolerance, identity, state) |
| Supervisor (UI) | Fresh PIN and reason for an override; report date range | HTTP/JSON | PIN verified against a hashed credential; reason mandatory |
| OrgaTEX | Batch list and detail (id, order, machine, fabric, shade, status, schedule, recipe ref); recipe with components (chemical id and name, target, unit, tolerance if provided, proposed lot) | JSON | Schema-validated at the adapter; unknown or malformed data rejected, not passed on |
| Scales | Net weight reading, stable flag, scale status (connected, calibration due) | JSON | Unit and resolution checked against scale configuration; stale or missing readings treated as unavailable |
| Scanner | Scan events: batch card, dyestuff barcode, operator badge, container tag | JSON | Unknown or unreadable code produces an error only |
| Configuration | Scale definitions, 3 kg threshold, default tolerances, approaching percentage | Database / seed data | Changeable without redeployment (FR-47) |

### Outbound (from WeighingMS)

| To | Data | Guarantee |
|----|------|-----------|
| OrgaTEX | Actual consumption per component against a batch; batch status (WEIGHING, WEIGHED) | **Idempotent**; failure leaves write-back PENDING and retryable (FR-33, FR-34) |
| Scales | Tare command | Result confirmed by the next reading (FR-18) |
| Printer | Ticket content (batch, order, machine, shade, date, operator, components target and actual, status, barcode) | Failure does not block completion; retry and reprint (FR-35 to FR-37) |
| Operator / Supervisor (UI) | Live weight, classification, progress, summaries, reports | Never shows a stale weight as live (FR-38) |
| Database (own) | Weighing records, audit events, operators, containers, scale configuration, sessions, write-back state | Records immutable once confirmed; confirmed weighing persisted before the UI reports it (NFR-05, NFR-06) |

## Data Ownership

| Data | Owner (master) | WeighingMS role |
|------|----------------|-----------------|
| Batches (header, status) | OrgaTEX | Read; writes status WEIGHING and WEIGHED back |
| Recipe, components, recipe tolerances | OrgaTEX | Read-only |
| Dyestuff master and proposed lot | OrgaTEX (BRD 9.3) | Read; operator confirms the lot |
| Container master and tare | WeighingMS | Master |
| Scale configuration and calibration | WeighingMS | Master |
| Scale selection threshold, default tolerances | WeighingMS | Master (configurable) |
| Operators, supervisors, credentials | WeighingMS | Master |
| Weighing records, overrides, audit events, sessions | WeighingMS | Master; immutable once confirmed |
| Actual consumption | OrgaTEX | Writes it there; keeps its own record |
| Ticket content | WeighingMS | Generated from its records |

## Integration Boundaries

Every external system is reached through exactly one **adapter interface** in the WeighingMS API. Business logic and the UI never call a dummy or a real system directly.

| Adapter | Responsibility | Training implementation | Contract status |
|---------|----------------|-------------------------|-----------------|
| OrgaTEX adapter | Batches, recipe, consumption posting, status update | Calls Dummy OrgaTEX | `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe`, `POST /api/batches/:batchId/consumption` (workbook). Status update, proposed lot data: *Proposed* |
| Scale adapter | List scales, status, weight stream, tare | Calls Dummy Scale | `GET /api/scales`, `GET /api/scales/:scaleId/status`, `GET /api/scales/:scaleId/weight`, `POST /api/scales/:scaleId/tare` (workbook) |
| Scanner adapter | Deliver the four scan types | Calls Dummy Scanner | *Proposed* (the workbook lists no scanner endpoints) |
| Printer adapter | Print a ticket | Calls Dummy Printer | `POST /api/tickets` (workbook) |
| Simulator and fault injection | Drive scale scenarios; make a dummy unavailable; set a scale past calibration | Dummy services only | *Proposed*; absent from production |

The WeighingMS API (what the browser calls) is designed at Units. The workbook's example paths describe the **Dummy services**, which listen on their own port; the WeighingMS API uses its own port, so the two sets of `/api/...` paths do not collide.

**Adapter rules**
- Interfaces are written in terms of business meaning (`getReleasedBatches`, `readWeight`), not dummy wire formats.
- Adapters validate and translate external data into internal types, using integer milligrams.
- No scenario data lives in the UI or business logic; swapping an adapter requires no change to either (DUM-6, NFR-12).
- The Dummy services reproduce realistic failure modes: delay, disconnection, an unreachable service, calibration due.

## Failure Boundaries

| Failing dependency | Detected by | System behaviour | Requirement |
|--------------------|-------------|------------------|-------------|
| Selected scale unreachable or disconnected | Reading missing or stale for more than 2 s, or status endpoint | Show "Scale unavailable" instead of a live value; confirmation blocked on UI and server; recovers automatically | FR-38 |
| Scale calibration due | Scale status | That scale shows out of calibration; confirmation for its components blocked; other scale still usable | FR-13 |
| OrgaTEX unreachable at queue or recipe load | Adapter error | Error state; no partial or stale list; weighing cannot start | FR-01, FR-05 |
| OrgaTEX unreachable at completion | Adapter error | Batch completes locally; write-back PENDING with idempotent Retry; ticket still prints | FR-34 |
| Printer unavailable | Adapter error | Batch completion not blocked; failure shown; print can be retried and reprinted | FR-36, FR-37 |
| Scanner unavailable | Device status | Status strip shows it; batches can still be selected by touch; behaviour for dyestuff identity without a scanner is **open** | FR-40, UQ-7 |
| Database unavailable | Persistence error | A confirmation cannot be recorded, so it is refused with an error; the UI never reports WEIGHED without a persisted record | NFR-06 |
| Browser or app closed mid-batch | Batch status WEIGHING | Batch resumes; confirmed components kept; no duplicate | FR-44 |
| Wrong credentials or non-supervisor override | Auth | Action refused; nothing recorded as successful | FR-26, FR-41, FR-42 |

**Blast radius.** A failure in one external system never corrupts weighing records: confirmed records are written only by WeighingMS, are immutable, and are persisted before the UI shows success. A failure may block a step, but never produces a record that looks successful when it was not.

## Trust and Security Boundaries

- **Browser to WeighingMS API:** authenticated session (badge + PIN, short-lived token); supervisor PIN re-entered for each override. PINs and tokens never logged.
- **WeighingMS API to Dummy services:** training network only, no credentials. Real integrations will need their own authentication (unknown, UQ-2).
- **Dummy services are never exposed** as part of the operator UI. Simulator and fault injection exist only in the training build.

## High-Level Constraints

- Real OrgaTEX, scales, scanner and printer are unavailable; dummies are used.
- Runs locally with Docker Compose (MongoDB replica set, WeighingMS API, Dummy services) and a Vite-built web UI.
- Recipes remain owned by OrgaTEX and are read-only to WeighingMS; no control of dispensing equipment.
- Quantities are integer milligrams across all boundaries; the adapters convert to and from external units.

## Key NFR Goals

- Displayed weight lags the scale by at most 200 ms; recipe appears within 3 s of selection (NFR-01, NFR-02).
- Business logic fully unit tested; boundaries covered by API tests against the dummies (NFR-04, NFR-14).
- Confirmed records immutable and durable; privileged actions audited (NFR-05, NFR-06, NFR-10).
- Replacing any dummy with a real system changes only its adapter (NFR-12).

## Open Design Items (not decided here)

| Item | Where it is decided |
|------|--------------------|
| Transport for live weight from the WeighingMS API to the browser (polling, server-sent events, WebSocket) to meet NFR-01 | Weighing Station unit design |
| How a real keyboard-wedge scanner would reach the app (browser versus server adapter) | Scanner unit design |
| Exact WeighingMS API routes and the *Proposed* dummy contracts (status update, scanner, simulator, fault injection) | Units (UQ-9) |
| Behaviour with the scanner unavailable for dyestuff identity | UQ-7 |
| Overshoot recovery behaviour | Workbook Step 24 (UQ-1) |
