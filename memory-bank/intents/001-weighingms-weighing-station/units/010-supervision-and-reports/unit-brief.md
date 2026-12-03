---
unit: 010-supervision-and-reports
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Supervision and Reports

## Purpose
Let a supervisor see, away from the station, how batches are progressing and where tolerance failures and overrides occurred.

## Scope
### In Scope
- Read-only list of batches in progress and completed, with per-component progress and write-back status
- Period report of tolerance failures and overrides for a date range: batch, chemical, operator, supervisor, reason
- Supervisor-only access
### Out of Scope
- Changing any record, audit export, a History screen (deferred, D-11)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-45 | Supervisor progress view | Should |
| FR-46 | Period report | Should |

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| BatchProgress | Read model | batchId, status, weighedCount, componentCount, writebackStatus |
| ExceptionReportRow | Read model | batchId, chemical, operator, supervisor, reason, occurredAt |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| listProgress | Batches in progress and completed | none | BatchProgress list |
| periodReport | Failures and overrides | date range | ExceptionReportRow list |

## Story Summary

- **Total Stories**: 2
- **Must Have**: 0
- **Should Have**: 2
- **Could Have**: 0

### Stories

- [ ] **001-supervisor-progress-view**: supervisor progress view - Should - Planned
- [ ] **002-period-exception-report**: period exception report - Should - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 009-weighing-session | Records and sessions |
| 002-operator-and-audit | Role guard, override audit events |
### Depended By
011 (supervisor screens).
### External Dependencies
None.

## Technical Context
- Location: `src/api` reporting module; query-side only, over existing collections.

## Constraints
- An OPERATOR session cannot access these views.

## Success Criteria
### Functional
- [ ] A SUPERVISOR session lists WEIGHING and WEIGHED batches with n of N progress
- [ ] A range containing one override reports exactly that override with its reason and authoriser
### Non-Functional
- [ ] Role check enforced on the server
### Quality
- [ ] Query logic unit tested first

## Planned Bolts

- **032-supervision-and-reports** (Simple): 001-supervisor-progress-view, 002-period-exception-report. Supervisor progress view and period report APIs.

## Notes
Should priority; the first unit to cut if scope shrinks.
