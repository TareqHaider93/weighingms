---
unit: 008-batch-and-recipe
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-04T01:05:00Z
---

# Unit Brief: Batch and Recipe

## Purpose
The production-order view of the station: which batches exist, which can be started, and what each recipe asks for.

## Scope
### In Scope
- Batch queue with all required fields and statuses
- Eligibility: only RELEASED and WEIGHING selectable; reason text for the rest (D-6)
- Selecting a batch by touch or by batch-card scan; unknown scan handling
- Recipe loading: components with chemical id, name, target, tolerance, proposed lot, sequence
- Keeping the selected batch and its recipe associated for the whole process
### Out of Scope
- Reading from OrgaTEX (005), weighing (009), scan hardware (006), rendering (011)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-01 | Batch queue | Must |
| FR-02 | Batch eligibility | Must |
| FR-03 | Select a batch | Must |
| FR-05 | Recipe loading | Must |

Supporting: FR-04, FR-06 (data for the header and recipe list). NFR-02 (recipe within 3 s) is owned here.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Batch | A dye batch to weigh | batchId, orderRef, machine, fabric, shade, componentCount, status, schedule, recipeRef |
| Recipe | Components required | recipeId, version, components |
| RecipeComponent | One chemical | componentId, chemicalId, name, code, targetMg, toleranceMg, sequence, proposedLot |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| listBatches | Queue with eligibility | none | Batch list with selectable flag and reason |
| selectBatch | Validate and select | batchId or scanned code | Batch + Recipe, or refusal |
| getRecipe | Recipe for a batch | batchId | Recipe |

## Story Summary

- **Total Stories**: 4
- **Must Have**: 4
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [x] **001-batch-queue-listing**: batch queue listing - Must - Complete
- [x] **002-batch-eligibility-rule**: batch eligibility rule - Must - Complete
- [ ] **003-select-batch**: select batch - Must - Planned
- [ ] **004-load-recipe**: load recipe - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 005-orgatex-integration | Source of batches and recipes |
| 001-weighing-rules | Quantity type |
### Depended By
009 (selected batch and recipe), 011 (queue screen).
### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| OrgaTEX (via 005) | Batch and recipe data | See 005 |

## Technical Context
- Location: `src/api` batch module; read-mostly, no recipe authoring.
- Server rejects non-eligible selection with `409`.

## Constraints
- Recipes are read-only (BRD C-01).
- With OrgaTEX unavailable the queue shows an error, never a stale list (FR-01, FR-05).

## Success Criteria
### Functional
- [x] Four seed batches shown with all fields; QUEUED shows "Not released"
- [ ] Touch and scan select the same batch; unknown scan changes nothing
- [ ] B-24187 loads five components within 3 seconds
### Non-Functional
- [ ] Recipe displayed within 3 s of selection (NFR-02)
### Quality
- [x] Eligibility rule unit tested first

## Planned Bolts

- **017-batch-and-recipe** (Simple): 001-batch-queue-listing, 002-batch-eligibility-rule. Batch queue and eligibility.
- **018-batch-and-recipe** (Simple): 003-select-batch, 004-load-recipe. Batch selection (touch and scan) and recipe loading.

## Notes
Workbook Step 19 (connect batch selection) lands here with the UI queue screen. Judgment call: could be DDD.
