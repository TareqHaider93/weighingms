---
stage: plan
bolt: 007-dummy-services
created: 2026-12-01T15:33:00Z
---

## Implementation Plan: dummy-services (bolt 007: skeleton and the Dummy OrgaTEX)

### Objective
Stand up the first training stand-in for an external system: a separate process, on its own port, that serves batches and recipes like OrgaTEX would, accepts the actual consumption (once) and lets a batch's status move forward. This is workbook Steps 16 to 18. Training contracts only, never claims about the real OrgaTEX.

### Stories in Scope
- **001-dummy-services-skeleton** (Must), DUM-6, SC-1: its own entry point and port, a health endpoint, a reset to the seed data, and an import boundary between the API and the dummy code.
- **002-dummy-orgatex-batches-and-recipes** (Must), DUM-1: `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe` with the seeded batches.
- **003-dummy-orgatex-consumption-and-status** (Must), DUM-1: `POST /api/batches/:batchId/consumption` (idempotent), a batch status update, and reading back what was stored.

### Deliverables

**`src/api/dummy-services/`** (new folder inside the API workspace, own entry point; decision U-2)
- `main.ts`: starts the server on the dummy port (default 4100)
- `app.ts` + `.test.ts`: the dummy Express app (health, reset, error format)
- `state.ts` + `.test.ts`: in-memory state with a deterministic reset to the seed
- `orgatex/seed-data.ts`: the training batches and recipes
- `orgatex/orgatex-routes.ts` + `.test.ts`: the endpoints below
- `orgatex/consumption-store.ts` + `.test.ts`: idempotent storage of consumption records

**Endpoints (training contract)**
- `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe` (workbook)
- `POST /api/batches/:batchId/consumption` (workbook), idempotent through an `Idempotency-Key` header
- `PATCH /api/batches/:batchId/status` (*proposed*, UQ-9): `RELEASED` to `WEIGHING` to `WEIGHED` only
- `GET /api/batches/:batchId/consumption` (*proposed*): shows what was stored, for the demonstration
- `GET /health` and `POST /admin/reset` (training only)

**Seed data (training)**: batch **B-24187** (order SO-9931, machine JET-04, shade Teal 4C, 100% CTN knit 480 kg) with the five components from the mockup (Blue RSPL, Red RB, Yellow RGB, Sodium Sulphate, Soda Ash) and their tolerances and lots; **B-24188**, **B-24190** and **B-24191** with the order, machine, fabric and shade from the mockup and invented recipes of 5, 7 and 4 components. Statuses: B-24187 and B-24190 `RELEASED`; B-24188 and B-24191 `QUEUED`. Quantities are served as a value plus a unit, grams for dyes and kilograms for auxiliaries (as the mockup shows), so the adapter's unit translation (bolt 011) has real work to do.

**Boundary rule (ESLint)**: `src/api/src/**` may not import from `dummy-services`, and `dummy-services` may only import the logging and error-handling helpers and the shared kernel, never API business logic. Enforced by a lint rule in `eslint.config.mjs`.

**`src/api/package.json`, `.env.example`**: scripts `dummy:start` and `dummy:dev`.

No new dependencies.

### Requirements and Stories Implemented
DUM-1, DUM-6, SC-1, SC-2 (the simulator comes in bolt 010). Unit 004 stories 001, 002, 003.

### APIs Involved
- **Dummy OrgaTEX (new)**: the endpoints above. It is not part of the WeighingMS API; the adapter in bolt 011 will call it.
- External: none.

### Dependencies
- Bolt 001 (quantity types and conversion): merged.
- Nothing new to install.

### Technical Approach
- **Test-first** with supertest against the dummy app, as in the other API bolts.
- **Behaves like an outside system**: its own port, its own data format (value and unit, string dates), its own error format, a missing or unknown resource gives 404, and state is in memory so a restart or a reset returns to the seed.
- **Idempotency.** A post needs `Idempotency-Key`; the same key again returns the stored record unchanged with an indicator header; a different key for a batch that already has consumption is refused with 409; a post without a key is 400.
- **Status moves forward only**; a `QUEUED` batch cannot be moved.
- **Simulator and fault injection come later** (bolt 010), so this bolt only reserves the structure.

### Decisions Requested at This Checkpoint
1. **Docker Compose service.** Story 001 says the dummy services run as a Compose service. A real container needs an image for the API code (a Dockerfile) that no bolt plans yet. I propose that this bolt provides the **separate process with a `pnpm` script** and adds the Compose service when the API itself is containerised, and records that as a deviation. Alternative: add a Compose service now that mounts the repository into a Node image, which needs the container to install dependencies and is slower to start.
2. **Training recipes for B-24188, B-24190 and B-24191** are invented (the mockup only gives their component counts). Agreed?
3. **Starting the server for the workbook's curl checks (Step 18)** is a dev-server start and needs your approval at that time.

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages; asked separately.
3 - **Type check, lint and format check.**
4 - **Starting the dummy server and running the workbook's curl calls** (Step 18): asked at the time; no database or Docker is needed.

### Acceptance Criteria
- [ ] The dummy services start as their own process on port 4100 and answer `GET /health`
- [ ] `POST /admin/reset` returns all state to the seed
- [ ] `GET /api/batches` returns B-24187, B-24188, B-24190 and B-24191 with order, machine, fabric, shade, component count and status; at least two are `RELEASED` and at least one is `QUEUED`
- [ ] B-24187's recipe has five components with name, code, target and tolerance, and the unit mix of the mockup
- [ ] An unknown batch is a 404 in the dummy's own error format
- [ ] The same consumption posted twice with one key stores one record; a different key for the same batch is 409; no key is 400
- [ ] Status moves only `RELEASED`, `WEIGHING`, `WEIGHED`; a `QUEUED` batch is refused
- [ ] The lint rule blocks an API file importing dummy code (shown by a probe) and a dummy file importing API business logic
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- The Compose service deviation (Decision 1).
- Both the dummy's data format and its endpoint extras (status update, read-back) are *proposed* contracts (UQ-9).

### Out of Scope
The dummy scales, scanner, printer, simulator panel and fault injection (bolts 008 to 010), the OrgaTEX adapter (bolt 011), authentication on the dummy.
