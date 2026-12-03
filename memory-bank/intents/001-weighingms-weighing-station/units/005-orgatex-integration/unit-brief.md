---
unit: 005-orgatex-integration
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: OrgaTEX Integration

## Purpose
The only place in WeighingMS that knows how OrgaTEX is reached: read batches and recipes, post actual consumption and status, and survive an outage without losing or duplicating a posting.

## Scope
### In Scope
- OrgaTEX adapter port (business-meaning interface) and its training implementation against Dummy OrgaTEX
- Validation and translation of external data into internal types in integer milligrams
- Idempotent consumption posting with an idempotency key; status update (WEIGHING, WEIGHED)
- Pending write-back store with retry; failure logging with diagnostic detail
### Out of Scope
- Deciding when a batch completes (009), eligibility rules (008), the dummy itself (004)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-33 | OrgaTEX write-back and status | Must |
| FR-34 | OrgaTEX unavailable | Must |

Supporting: FR-01, FR-05 (data source for 008), FR-31, FR-32 (write-back status shown). NFR-12 applies.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| ExternalBatch / ExternalRecipe | Validated OrgaTEX data | per DUM-1 fields, quantities in mg |
| ConsumptionPosting | One write-back | batchId, components with actual mg, idempotencyKey, state |
| WritebackState | Visible status | PENDING, CONFIRMED (with time), FAILED detail |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| getReleasedBatches / getBatch / getRecipe | Read | filters, ids | validated internal types |
| postConsumption | Idempotent write | ConsumptionPosting | CONFIRMED or PENDING |
| retryPending | Retry stored postings | none | updated states |
| updateBatchStatus | Advance status | batchId, status | result |

## Story Summary

- **Total Stories**: 4
- **Must Have**: 4
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [ ] **001-orgatex-adapter-reads**: orgatex adapter reads - Must - Planned
- [ ] **002-post-consumption-idempotently**: post consumption idempotently - Must - Planned
- [ ] **003-update-batch-status**: update batch status - Must - Planned
- [ ] **004-pending-writeback-and-retry**: pending writeback and retry - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Quantity type |
| 004-dummy-services | Training implementation target |
### Depended By
008 (batches, recipes), 009 (completion write-back).
### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| OrgaTEX (real, future) | Production system | Severe: interface unknown (A-1, UQ-2); confined to this adapter |

## Technical Context
- Location: `src/api` integration module, Express, Prisma for the pending store.
- Training contract: workbook endpoints plus the *Proposed* status update (UQ-9).

## Constraints
- Recipes are read-only to WeighingMS; only status and consumption are written.
- A retry after an ambiguous failure must never double-post (BRD IR-08).

## Success Criteria
### Functional
- [ ] One consumption record for B-24187 with five components in the dummy
- [ ] Repeating the same completion creates no second record
- [ ] With the dummy down: PENDING; after it returns, Retry posts once
### Non-Functional
- [ ] Failures logged with enough detail to diagnose (IR-09)
### Quality
- [ ] Adapter tests against the running dummy; unit tests for translation and idempotency, written first

## Planned Bolts

- **011-orgatex-integration** (Simple): 001-orgatex-adapter-reads. OrgaTEX adapter reads with validation and translation to milligrams.
- **012-orgatex-integration** (Simple): 002-post-consumption-idempotently, 003-update-batch-status, 004-pending-writeback-and-retry. Idempotent write-back, status updates, and PENDING with retry.

## Notes
Workbook Step 26 (write-back) lands here with 009.
