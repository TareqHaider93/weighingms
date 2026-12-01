---
intent: 001-weighingms-weighing-station
phase: inception
status: units-approved
updated: 2026-12-01T12:50:45Z
---

# WeighingMS Weighing Station - Unit Decomposition

> Workbook Step 10 (Checkpoint 3: `APPROVE UNITS`). Built from the approved Requirements (47 FR, 15 NFR, D-1..D-13), System Context (SC-1, SC-2) and standards. Stories and bolts come in Steps 11 and 12.

## Decomposition Principle

Units are **capabilities (bounded contexts), not screens.** The weighing workflow is one domain unit (`009-weighing-session`) that the UI renders; the UI is one consumer among several. Integrations are separate from domain logic, and the training dummies are separate from the real-system adapters, so replacing a dummy changes one adapter and no business logic (SC-1, NFR-12).

**"Independently developable and testable", not "independently deployed".** Most units are modules in the single WeighingMS API process, with their own interface and tests. There are three deployable artifacts: the web app, the WeighingMS API, and the Dummy services process (SC-1).

**Assignment convention.** Each FR has exactly **one primary owner unit**, where its main logic lives. Units that depend on it or render it (notably the UI) list it as *supporting* in their brief, so traceability is kept and no FR is counted twice.

## Units Overview

This intent decomposes into **12 units** (11 backend, training or foundation, 1 frontend). Unit 012 was added by replan after Checkpoint 4 (decision U-3):

| # | Unit | Type | Primary FRs | Bolt type | Size |
|---|------|------|------------|-----------|------|
| 001 | `001-weighing-rules` | backend (shared kernel) | 5 | DDD | M |
| 002 | `002-operator-and-audit` | backend | 3 | Simple | M |
| 003 | `003-station-configuration` | backend | 2 | Simple | S |
| 004 | `004-dummy-services` | training only | 0 (DUM-1..6) | Simple | L |
| 005 | `005-orgatex-integration` | backend (integration) | 2 | Simple | M |
| 006 | `006-device-integration` | backend (integration) | 7 | Simple | L |
| 007 | `007-ticket-and-printing` | backend (integration) | 3 | Simple | S |
| 008 | `008-batch-and-recipe` | backend | 4 | Simple | M |
| 009 | `009-weighing-session` | backend (core domain) | 13 | DDD | XL |
| 010 | `010-supervision-and-reports` | backend | 2 | Simple | S |
| 011 | `011-weighingms-weighing-station-ui` | frontend | 6 | Simple | XL |
| 012 | `012-project-foundation` | foundation | 0 (NFR-05/06/09/14/15) | Simple | M |

### 001-weighing-rules (shared kernel)
**Description**: The pure weighing logic: integer-milligram quantities and kg formatting, automatic scale selection, tolerance range, classification (UNDER / ACCEPTABLE / OVER), and the "Target achieved" and "Approaching" hints. No I/O. Used by the API and the UI.
**Primary FRs**: FR-11, FR-12, FR-19, FR-20, FR-21.
**Deliverables**: `src/shared` rules module with 100% covered unit tests (the workbook's 93.4/93.5/94.0/94.5/94.6 cases and the PDF's 1.000 kg example).
**Depends on**: none. **Depended by**: 003, 004, 005, 006, 007, 009, 010, 011.

### 002-operator-and-audit
**Description**: Operator and supervisor identity (badge + PIN, hashed PINs, short-lived sessions), roles, supervisor re-authentication for privileged actions, and the immutable audit trail.
**Primary FRs**: FR-41, FR-42, FR-43.
**Deliverables**: Operator store and seed users, sign-in and PIN-check services, role guard, audit event store and writer.
**Depends on**: none (the badge scan event arrives through 006 at the integration layer). **Depended by**: 009, 010, 011.

### 003-station-configuration
**Description**: The configuration the rules need, held as data: scale definitions (name, capacity, resolution, calibration due), the 3 kg threshold, default tolerances, the "approaching" percentage, and the container master with tare.
**Primary FRs**: FR-10 (container and tare), FR-47 (configurable rules).
**Deliverables**: Configuration collections and seed data, read API, container lookup and validation.
**Depends on**: 001. **Depended by**: 009, 011.

### 004-dummy-services (training only)
**Description**: The four dummy systems and their simulator: Dummy OrgaTEX, Dummy Scale (two scales, streaming readings, scenarios), Dummy Scanner, Dummy Printer, plus the simulator panel and fault injection. A separate process on its own port (SC-1, SC-2).
**Primary requirements**: DUM-1 to DUM-6 (no FR; they exist so the FRs can be demonstrated and tested).
**Deliverables**: Dummy services process with the workbook's endpoints and the *Proposed* ones, seed data (B-24187 and the other batches), simulator panel and API, fault injection.
**Depends on**: 001 (quantity type). **Depended by**: 005, 006, 007 (for testing against), and the demo.

### 005-orgatex-integration
**Description**: The OrgaTEX adapter: retrieving batches and recipes, posting actual consumption idempotently, updating batch status, and the PENDING write-back with retry when OrgaTEX is down.
**Primary FRs**: FR-33, FR-34.
**Deliverables**: Adapter interface and training implementation, DTO validation and translation to milligrams, idempotency key handling, pending write-back store and retry.
**Depends on**: 001, 004. **Depended by**: 008, 009.

### 006-device-integration
**Description**: The scale and scanner adapters and device health: live weight with stable flag, tare command, calibration status, scale-unavailable detection, the four scan event types, and the device status aggregate for the status strip.
**Primary FRs**: FR-13, FR-15, FR-16, FR-18, FR-38, FR-39, FR-40.
**Deliverables**: Scale and scanner adapter interfaces and training implementations, live-weight stream to the API, device status service.
**Depends on**: 001, 004. **Depended by**: 009, 011.

### 007-ticket-and-printing
**Description**: Ticket content generation from a batch summary, the printer adapter, retry when the printer is down, and reprint marked REPRINT.
**Primary FRs**: FR-35, FR-36, FR-37.
**Deliverables**: Ticket builder (override-aware), printer adapter and training implementation, print and reprint service.
**Depends on**: 001, 004. **Depended by**: 009, 011.

### 008-batch-and-recipe
**Description**: The production-order view: the batch queue, eligibility (RELEASED and WEIGHING selectable), batch selection by touch or scan, and loading the recipe with its components, proposed lots and tolerances.
**Primary FRs**: FR-01, FR-02, FR-03, FR-05.
**Deliverables**: Batch and recipe read models, eligibility rule, selection service, API for the queue and recipe.
**Depends on**: 005, 001. **Depended by**: 009, 011.

### 009-weighing-session (core domain)
**Description**: The weighing workflow itself: one session per batch; component states; dyestuff identity, lot and container preconditions; confirm gating; the immutable weighing record; supervisor override; quit; overshoot handling; batch completion and summary; review; resume. Orchestrates write-back and ticket on completion.
**Primary FRs**: FR-07, FR-08, FR-09, FR-14, FR-24, FR-25, FR-26, FR-27, FR-28, FR-30, FR-31, FR-32, FR-44.
**Deliverables**: Weighing session aggregate and state machine, weighing record store (immutable), confirmation service with server-side checks, completion orchestration, summary read model.
**Depends on**: 001, 002, 003, 005, 006, 007, 008. **Depended by**: 010, 011.

### 010-supervision-and-reports
**Description**: Read-only supervisor views over the stored records: batches in progress and completed with per-component progress, and the period report of tolerance failures and overrides.
**Primary FRs**: FR-45, FR-46.
**Deliverables**: Progress and report read models and APIs, supervisor-only access.
**Depends on**: 009, 002. **Depended by**: 011.

### 011-weighingms-weighing-station-ui (frontend)
**Description**: The operator terminal in the mockup's visual language: batch queue, recipe rail, weighing screen, completion and ticket, sign-in, override form, error and status banners, supervisor views. Presentation only; every rule is enforced on the server.
**Primary FRs**: FR-04, FR-06, FR-17, FR-22, FR-23, FR-29. It renders almost every other user-facing FR (see mapping).
**Deliverables**: React + Vite single-page app with feature folders (batch-queue, weighing, completion and ticket, sign-in, supervisor), API client, accessibility and touch-size rules.
**Depends on**: 001 and all backend units' APIs. **Depended by**: none.

### 012-project-foundation (added by replan, decision U-3)
**Description**: The base every other unit builds on: pnpm workspace (shared, api, web), strict TypeScript, ESLint, Prettier, Vitest; the local MongoDB replica set in Docker Compose; the Prisma connection, repository base and protected-record helper; the shared `AppError`, error handler and logging conventions. Found missing at Construction Step 13.
**Primary requirements**: NFR-05, NFR-06, NFR-09, NFR-14, NFR-15 (no FR; infrastructure all FRs depend on).
**Deliverables**: A running workspace skeleton and local stack that every later bolt extends.
**Depends on**: none. **Depended by**: every unit; bolts 001 and 003 (the first bolts of the dependency-free units) wait for its bolt 034.

## Dependency Graph

```mermaid
flowchart TD
    U001["001 weighing-rules<br/>(DDD)"]
    U002["002 operator-and-audit"]
    U003["003 station-configuration"]
    U004["004 dummy-services<br/>(training only)"]
    U005["005 orgatex-integration"]
    U006["006 device-integration"]
    U007["007 ticket-and-printing"]
    U008["008 batch-and-recipe"]
    U009["009 weighing-session<br/>(DDD, core)"]
    U010["010 supervision-and-reports"]
    U011["011 weighingms-weighing-station-ui"]
    U012["012 project-foundation<br/>(first bolt)"]

    U012 --> U001
    U012 --> U002
    U001 --> U003
    U001 --> U004
    U001 --> U005
    U001 --> U006
    U001 --> U007
    U004 --> U005
    U004 --> U006
    U004 --> U007
    U005 --> U008
    U001 --> U008
    U001 --> U009
    U002 --> U009
    U003 --> U009
    U005 --> U009
    U006 --> U009
    U007 --> U009
    U008 --> U009
    U009 --> U010
    U002 --> U010
    U001 -.-> U011
    U008 --> U011
    U009 --> U011
    U006 --> U011
    U007 --> U011
    U010 --> U011
    U003 --> U011
    U002 --> U011
```

## Execution Order (build tiers)

Units in the same tier have no dependency on each other and can be built in parallel (git worktrees, one PR per bolt).

| Tier | Units | Notes |
|------|-------|-------|
| Foundation | 012 project-foundation | Bolt 034 runs first; every other bolt waits for it (decision U-3) |
| 0 | 001 weighing-rules, 002 operator-and-audit | Foundations; wait only for 012 |
| 1 | 003 station-configuration, 004 dummy-services | Need 001 only |
| 2 | 005 orgatex-integration, 006 device-integration, 007 ticket-and-printing | Need 001 and 004 |
| 3 | 008 batch-and-recipe | Needs 005 |
| 4 | 009 weighing-session | Needs tiers 0 to 3 |
| 5 | 010 supervision-and-reports | Needs 009 |
| UI | 011 weighingms-weighing-station-ui | Grows alongside: the queue screen once 008 exists, the weighing screen once 009 exists; the workbook's Step 19 to 27 order guides this |

The workbook's order (dummy APIs first, then batch selection, weighing, scale, tolerance, progression, overshoot, confirmation, write-back, ticket) maps onto this: Step 16 to 18 = 004; Step 19 = 008 + UI queue; Steps 20 to 27 = 009 and its integrations with the UI.

## Requirement-to-Unit Mapping (FR)

| FR | Requirement | Primary unit | Also rendered by UI (011) |
|----|-------------|--------------|--------------------------|
| FR-01 | Batch queue | 008 | yes |
| FR-02 | Batch eligibility | 008 | yes |
| FR-03 | Select a batch | 008 | yes |
| FR-04 | Batch context header | 011 | n/a |
| FR-05 | Recipe loading | 008 | yes |
| FR-06 | Recipe list | 011 | n/a |
| FR-07 | Select a chemical | 009 | yes |
| FR-08 | Dyestuff identity verification | 009 | yes |
| FR-09 | Dyestuff lot | 009 | yes |
| FR-10 | Container and tare | 003 | yes |
| FR-11 | Automatic scale selection | 001 | yes |
| FR-12 | Scale-specific evaluation | 001 | no |
| FR-13 | Scale calibration status | 006 | yes |
| FR-14 | No manual scale choice | 009 | yes |
| FR-15 | Live weight | 006 | yes |
| FR-16 | Reading stability | 006 | yes |
| FR-17 | Weighing display and band | 011 | n/a |
| FR-18 | Re-tare | 006 | yes |
| FR-19 | Acceptable range | 001 | yes |
| FR-20 | Classification | 001 | yes |
| FR-21 | Visual hints | 001 | yes |
| FR-22 | Status messages | 011 | n/a |
| FR-23 | Visual indicators | 011 | n/a |
| FR-24 | Confirm gating | 009 | yes |
| FR-25 | Weighing record | 009 | no |
| FR-26 | Supervisor override | 009 | yes |
| FR-27 | Quit a component | 009 | yes |
| FR-28 | Overshoot handling | 009 | yes |
| FR-29 | Progress | 011 | n/a |
| FR-30 | Batch completion | 009 | yes |
| FR-31 | Completion summary | 009 | yes |
| FR-32 | Review completed batches | 009 | yes |
| FR-33 | OrgaTEX write-back and status | 005 | yes |
| FR-34 | OrgaTEX unavailable | 005 | yes |
| FR-35 | Ticket generation | 007 | yes |
| FR-36 | Printer unavailable | 007 | yes |
| FR-37 | Ticket reprint | 007 | yes |
| FR-38 | Scale unavailable | 006 | yes |
| FR-39 | Scanner events | 006 | yes |
| FR-40 | Device status | 006 | yes |
| FR-41 | Operator identification | 002 | yes |
| FR-42 | Privileged actions | 002 | yes |
| FR-43 | Audit trail | 002 | no |
| FR-44 | Resume an interrupted batch | 009 | yes |
| FR-45 | Supervisor progress view | 010 | yes |
| FR-46 | Period report | 010 | yes |
| FR-47 | Configurable rules | 003 | no |

Counts: 001=5, 002=3, 003=2, 005=2, 006=7, 007=3, 008=4, 009=13, 010=2, 011=6; total **47**, none missing, none duplicated.

## Other Requirements Mapping

| Requirement | Unit(s) |
|-------------|---------|
| DUM-1 Dummy OrgaTEX | 004 |
| DUM-2 Dummy Scales + simulator | 004 |
| DUM-3 Dummy Scanner | 004 |
| DUM-4 Dummy Printer | 004 |
| DUM-5 Fault injection | 004 |
| DUM-6 Boundary: no scenario data in UI or logic | 004, 005, 006, 007 (adapters), 011 (check) |
| NFR-01 Weight lag <= 200 ms | 006 (stream), 011 (render) |
| NFR-02 Recipe <= 3 s | 008 |
| NFR-03, NFR-04 Integer mg, boundary correctness | 001 |
| NFR-05, NFR-06 Immutable and durable records | 009 |
| NFR-07, NFR-08, NFR-13 Touch, legibility, externalised text | 011 |
| NFR-09, NFR-10 Security and audit | 002 |
| NFR-11 Configurable without redeploy | 003 |
| NFR-12 Replaceable integrations | 004, 005, 006, 007 |
| NFR-14 Test-first and E2E | every unit; tooling set up by 012; E2E in `playwright/` (Step 29) |
| NFR-15 Observability | every unit (logging standard); logger and error handler provided by 012 |

## Why These Boundaries (and what was rejected)

- **No unit per screen.** Three screens, but the weighing screen alone depends on rules, configuration, devices, session state and identity. A "screen" unit would own no rules.
- **Weighing rules separate from the session.** The rules are pure, shared with the UI, and must reach 100% coverage; the session is stateful, transactional and I/O heavy.
- **Integrations separate from domain.** OrgaTEX, devices and printing each hide one external contract behind one adapter (IR-07). They are separate units because their failure modes differ (FR-34, FR-36, FR-38).
- **Dummies separate from adapters.** The dummy process is training-only and will be deleted or left unused when real systems exist.
- **`009-weighing-session` is large on purpose.** Splitting identity, override, overshoot and completion across units would scatter the invariants "a record is immutable and never looks successful when it wasn't". It is the only unit with 13 FRs and is planned as several bolts.
- **Configuration as its own unit** keeps the rules pure (they receive configuration as input) and makes FR-47 testable alone.
- **Supervision and reports separate** because they are read-only, Should priority, and the first thing to cut if scope shrinks (D-11).

## Independence Validation

| Unit | Interface | Failure does not cascade because | Deployed as |
|------|-----------|----------------------------------|-------------|
| 001 | Pure functions and types | No I/O | Package `src/shared` |
| 002 | Auth and audit service | Auth refusal blocks only privileged actions | API module |
| 003 | Configuration read API | Cached config; defaults seeded | API module |
| 004 | Training HTTP contracts | Not part of production | Dummy services process |
| 005 | OrgaTEX adapter port | Outage leaves write-back PENDING | API module |
| 006 | Scale and scanner adapter ports | Scale loss blocks confirm only | API module |
| 007 | Printer adapter port | Print failure never blocks completion | API module |
| 008 | Queue and recipe read API | Failure blocks starting a batch only | API module |
| 009 | Session API | Persists before reporting success | API module |
| 010 | Read-only report API | Read models only | API module |
| 011 | Calls the WeighingMS API only | Shows error states; never invents data | Web app (Vite build) |
| 012 | Workspace, tooling, repository base, error and logging conventions | Build-time base; units use its conventions but do not call it at run time | Workspace configuration |

## Consequences to Record

- **Location of 004 (decision U-2, 2026-12-01).** The Dummy services live in a `dummy-services` folder inside the `src/api` workspace with their own entry point and port (SC-1 still holds: a separate process). No fourth workspace package is added, so the approved coding standard is **unchanged**. The boundary is enforced by an import rule (the API never imports dummy code except to wire the training adapters; the dummy never imports API business logic), which is weaker than a separate package and is checked in code review and by a lint rule.
- **Bolt types.** DDD for 001 and 009 (domain-heavy). Simple for everything else (integration, utility, UI). The catalog's default for backend is DDD; the deviation follows the workbook's guidance ("Simple for UI/integration/utility, DDD for domain-heavy backend work"). `002-operator-and-audit` and `008-batch-and-recipe` are judgment calls that could be DDD.
- **Unit 012 (decision U-3).** At Construction Step 13 no bolt was found that creates the project scaffolding, so unit 012-project-foundation, 4 stories and bolt 034 were added by replan. Its bolt number is 034 but it runs first: bolts 001 and 003 require it.
- **Estimated size** is relative (S/M/L/XL), refined when stories and bolts are planned.
