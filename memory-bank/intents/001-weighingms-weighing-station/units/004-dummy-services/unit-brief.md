---
unit: 004-dummy-services
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Dummy Services (training only)

## Purpose
Stand in for the four external systems that do not exist yet, behaving like real integrations, so the whole workflow can be built, demonstrated and tested end to end. Training contracts only, never claims about the real systems.

## Scope
### In Scope
- Dummy OrgaTEX: batches, batch detail, recipe, consumption posting (idempotent), status update
- Dummy Scale: Precision (3 kg, 0.1 g) and Heavy-Duty (32 kg, 1 g), streaming readings with a stable flag, tare, status, calibration state
- Dummy Scanner: the four scan types
- Dummy Printer: ticket rendering and print status
- Simulator panel and API: dispense, overshoot, stall, reset; fault injection (any dummy unavailable, scale past calibration)
- Seed data: B-24187 / SO-9931 / JET-04 / Teal 4C with five components; B-24188, B-24190, B-24191
### Out of Scope
- Real OrgaTEX, scale, scanner or printer contracts; anything the WeighingMS API does (adapters are 005, 006, 007)

## Assigned Requirements
| Requirement | Summary | Priority |
|-------------|---------|----------|
| DUM-1 | Dummy OrgaTEX with seed data | Must |
| DUM-2 | Dummy Scales and simulator scenarios | Must |
| DUM-3 | Dummy Scanner | Must |
| DUM-4 | Dummy Printer | Must |
| DUM-5 | Fault injection | Must |
| DUM-6 | No scenario data in UI or business logic | Must |

No FR is owned here; this unit exists so that FR-13, FR-15, FR-33, FR-34, FR-35, FR-36, FR-38 and FR-39 can be built and demonstrated.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| SeedBatch / SeedRecipe | Training batches and recipe components | per requirements DUM-1 (quantities in mg) |
| SimulatedScale | A scale with a scenario | scaleId, resolution, stable flag, scenario, connected |
| Scenario | How weight evolves | gradual rise, stall below range, enter range, overshoot, reset |
| FaultState | Injected failure | target dummy, mode |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| Workbook endpoints | `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe`, `POST /api/batches/:batchId/consumption`, `GET /api/scales`, `GET /api/scales/:scaleId/status`, `GET /api/scales/:scaleId/weight`, `POST /api/scales/:scaleId/tare`, `POST /api/tickets` | per contract | per contract |
| Proposed (UQ-9) | Batch status update, scanner events, simulator control, fault injection | per contract | per contract |

## Story Summary

- **Total Stories**: 7
- **Must Have**: 7
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [ ] **001-dummy-services-skeleton**: dummy services skeleton - Must - Planned
- [ ] **002-dummy-orgatex-batches-and-recipes**: dummy orgatex batches and recipes - Must - Planned
- [ ] **003-dummy-orgatex-consumption-and-status**: dummy orgatex consumption and status - Must - Planned
- [ ] **004-dummy-scales**: dummy scales - Must - Planned
- [ ] **005-dummy-scale-scenarios**: dummy scale scenarios - Must - Planned
- [ ] **006-dummy-scanner-and-printer**: dummy scanner and printer - Must - Planned
- [ ] **007-simulator-panel-and-fault-injection**: simulator panel and fault injection - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Quantity type and scale resolutions |
### Depended By
005, 006, 007 (tested against it), and the demonstration.
### External Dependencies
None.

## Technical Context
- Location: a `dummy-services` folder inside the `src/api` workspace with its **own entry point**, so it runs as a separate process on its own port (SC-1), TypeScript + Express, run by Docker Compose. No new workspace package; the coding standard is unchanged (decision U-2).
- Boundary rule: the WeighingMS API code never imports from `dummy-services` except to wire the training adapters; `dummy-services` never imports API business logic (only shared types from `src/shared`).
- Simulator panel is a small served page; the same actions are API calls for Playwright and curl.
- State is in memory with a documented reset; consumption records are kept so the workbook can show "stored data".

## Constraints
- Contracts are training contracts, not real ones; no authentication.
- Realistic values: scale readings respect each scale's resolution and appear to settle.
- Never imported by the UI or by business logic; only reached through adapters.

## Success Criteria
### Functional
- [ ] The workbook's curl calls return the batch list, B-24187, its recipe and accept a consumption post
- [ ] Scenarios available: gradual rise, stall below range, enter range, exceed range
- [ ] Each dummy can be made unavailable; Precision Scale can be set past calibration
### Non-Functional
- [ ] Scale readings available at 10 per second or better
### Quality
- [ ] API tests for every endpoint; reset is deterministic

## Planned Bolts

- **007-dummy-services** (Simple): 001-dummy-services-skeleton, 002-dummy-orgatex-batches-and-recipes, 003-dummy-orgatex-consumption-and-status. Dummy services skeleton and the Dummy OrgaTEX with seed data, consumption and status.
- **008-dummy-services** (Simple): 004-dummy-scales, 005-dummy-scale-scenarios. Dummy scales (Precision and Heavy-Duty) with streaming readings and scenarios.
- **009-dummy-services** (Simple): 006-dummy-scanner-and-printer. Dummy scanner (four scan types) and Dummy Printer.
- **010-dummy-services** (Simple): 007-simulator-panel-and-fault-injection. Simulator panel and fault injection.

## Notes
Workbook Steps 16 to 18 (build, seed, curl-test the dummies) are delivered by this unit.
