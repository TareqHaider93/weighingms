---
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: ddd-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Weighing Session (core domain)

## Purpose
The heart of the product: guiding a batch through its components and making sure that **a weighing is recorded as successful only when it truly was**, never otherwise, and never changed afterwards.

## Scope
### In Scope
- One weighing session per batch; component states PENDING, ACTIVE, WEIGHED, OVERRIDDEN
- Selecting a chemical (free order, next suggested); reset on switch
- Preconditions: dyestuff identity verified, lot confirmed, container confirmed
- Confirm gating, enforced on the server: result ACCEPTABLE, stable reading, identity, lot, container, scale connected and in calibration
- The immutable weighing record with snapshot of target, tolerance, scale, lot, container, tare, operator
- Supervisor override (PIN + reason, result OVERRIDDEN); quit a component
- Overshoot handling: surplus shown, normal confirmation blocked, no automatic recalculation (policy at Step 24)
- No manual scale choice (server rejects a different scale)
- Batch completion, summary read model, review of completed batches, resume of an interrupted batch
- Orchestrating write-back (005) and ticket (007) on completion
### Out of Scope
- Classification maths (001), live readings (006), identity checks (002), write-back mechanics (005), printing mechanics (007), rendering (011)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-07 | Select a chemical | Must |
| FR-08 | Dyestuff identity verification | Must |
| FR-09 | Dyestuff lot | Must |
| FR-14 | No manual scale choice | Must |
| FR-24 | Confirm gating | Must |
| FR-25 | Weighing record | Must |
| FR-26 | Supervisor override | Must |
| FR-27 | Quit a component | Must |
| FR-28 | Overshoot handling | Must |
| FR-30 | Batch completion | Must |
| FR-31 | Completion summary | Must |
| FR-32 | Review completed batches | Must |
| FR-44 | Resume an interrupted batch | Should |

NFR-05 (immutable records) and NFR-06 (durable before reported) are owned here.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| WeighingSession (aggregate) | One batch's weighing | sessionId, batchId, operatorId, startedAt, completedAt, status |
| ComponentWeighing | State of one component | componentId, state, identityVerified, lotConfirmed, containerConfirmed |
| WeighingRecord | Immutable confirmed result | job, chemical, targetMg, actualMg, toleranceMin/MaxMg, scale, result, lot, container, tareMg, operator, confirmedAt, override |
| Override | Authorised exception | supervisor, reason, authorisedAt |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| startSession / resume | Open or reopen a batch | batchId, operator | session |
| selectComponent | Make a component active | componentId | session state |
| verifyIdentity / confirmLot / confirmContainer | Preconditions | scan or confirmation | state |
| confirmWeighing | Validate and record | reading, component | WeighingRecord or refusal |
| overrideWeighing | Supervisor exception | supervisor PIN, reason | record OVERRIDDEN |
| quitComponent | Abandon attempt | componentId | state, audit event |
| completeSession | Finish the batch | none | summary, write-back, ticket |
| getSummary | Summary and records | batchId | summary read model |

## Story Summary

- **Total Stories**: 13
- **Must Have**: 12
- **Should Have**: 1
- **Could Have**: 0

### Stories

- [ ] **001-start-weighing-session**: start weighing session - Must - Planned
- [ ] **002-select-chemical**: select chemical - Must - Planned
- [ ] **003-verify-dyestuff-identity**: verify dyestuff identity - Must - Planned
- [ ] **004-confirm-lot-and-container**: confirm lot and container - Must - Planned
- [ ] **005-enforce-automatic-scale**: enforce automatic scale - Must - Planned
- [ ] **006-gate-confirmation**: gate confirmation - Must - Planned
- [ ] **007-record-confirmed-weighing**: record confirmed weighing - Must - Planned
- [ ] **008-supervisor-override**: supervisor override - Must - Planned
- [ ] **009-quit-component**: quit component - Must - Planned
- [ ] **010-block-overshoot-and-report-surplus**: block overshoot and report surplus - Must - Planned
- [ ] **011-complete-batch**: complete batch - Must - Planned
- [ ] **012-completion-summary-and-review**: completion summary and review - Must - Planned
- [ ] **013-resume-interrupted-session**: resume interrupted session - Should - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Classification and scale selection |
| 002-operator-and-audit | Operator, supervisor authorisation, audit |
| 003-station-configuration | Rule inputs, container master |
| 005-orgatex-integration | Write-back and status |
| 006-device-integration | Readings, stability, scale status, scans |
| 007-ticket-and-printing | Ticket on completion |
| 008-batch-and-recipe | Selected batch and recipe |
### Depended By
010 (records), 011 (all weighing screens).
### External Dependencies
None directly; reaches external systems only through the adapters.

## Technical Context
- Location: `src/api` weighing module with domain / application / infrastructure layers.
- MongoDB through Prisma behind repositories; a confirmed weighing and its follow-up entries are saved in one transaction on the replica set.
- Immutability enforced in the repository layer or a Prisma client extension (data-stack standard).

## Constraints
- The server revalidates every confirmation; the UI is never trusted (FR-24).
- A confirmed weighing is persisted before the UI reports it (NFR-06). Corrections are new records.
- A second confirmation of the same component creates no second record.
- Overshoot recovery beyond blocking is **not implemented** until Step 24 (D-13, UQ-1).

## Success Criteria
### Functional
- [ ] An API confirmation of 94.6 g for Yellow RGB is refused with `WEIGHT_OUT_OF_TOLERANCE`
- [ ] Operator PIN cannot override; supervisor PIN and a reason produce an OVERRIDDEN record and an audit event
- [ ] A batch with four of five components weighed cannot complete (UI and API)
- [ ] After a reload, confirmed components remain and no duplicate record is created
### Non-Functional
- [ ] No update or delete path for confirmed records (NFR-05)
### Quality
- [ ] 100% coverage on the domain layer and 90% on the application layer; tests written first

## Planned Bolts

- **020-weighing-session** (DDD): 001-start-weighing-session, 002-select-chemical. Weighing session aggregate: start and select chemical.
- **022-weighing-session** (DDD): 003-verify-dyestuff-identity, 004-confirm-lot-and-container, 005-enforce-automatic-scale, 006-gate-confirmation. Identity, lot and container preconditions, automatic scale enforcement and confirm gating.
- **023-weighing-session** (DDD): 007-record-confirmed-weighing, 009-quit-component. Immutable weighing record and quit.
- **024-weighing-session** (DDD): 008-supervisor-override. Supervisor override.
- **025-weighing-session** (DDD): 010-block-overshoot-and-report-surplus. Overshoot: block, report surplus, no recalculation.
- **026-weighing-session** (DDD): 011-complete-batch, 012-completion-summary-and-review. Batch completion, summary and review, with write-back and ticket orchestration.
- **027-weighing-session** (DDD): 013-resume-interrupted-session. Resume an interrupted session.

## Notes
Largest unit. Workbook Steps 23 to 27 land here.
