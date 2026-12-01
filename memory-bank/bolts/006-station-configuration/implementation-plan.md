---
stage: plan
bolt: 006-station-configuration
created: 2026-12-01T15:31:00Z
---

## Implementation Plan: station-configuration (bolt 006: container master and lookup)

### Objective
Know which containers exist and how much each weighs empty, so the net weight excludes the container and every weighing record can name the container used. The operator can look a container up by id or by the tag a scanner delivers, and unknown or out-of-service containers are refused.

### Stories in Scope
- **004-container-master-and-lookup** (Must), FR-10: a seeded container is found by id or tag and its tare is returned in milligrams; an unknown container is rejected with a clear error; one marked out of service is rejected.

### Deliverables

**`src/api/prisma/schema.prisma`** (modified): a `Container` model (id, type, tag, tare, in-service flag; the tag is unique) and a container type enum (`BUCKET`, `DRUM`, `BAG`).

**`src/api/src/containers/`** (new)
- `container.ts`: the container shape
- `container-repository.ts`: find by id or tag; save
- `container-service.ts` + `.test.ts`: `lookup` (id or tag) returning the tare as a validated quantity, or a typed refusal
- `container-routes.ts` + `.test.ts`: `GET /containers/:idOrTag` for any signed-in user
- `seed-containers.ts` + `.test.ts`, `seed-containers-cli.ts`: the training containers; safe to run twice
- `prisma-container-repository.ts`, `testing/in-memory-container-repository.ts`

**`src/api/src/app.ts`, `main.ts`, `package.json`** (modified): mount the route, create the service, add a `seed:containers` script.

**`tests/database/containers.integration.test.ts`** (new, Docker): the seeded containers read back with the right tare; unknown and out-of-service lookups are refused.

Seed (training data from the mockup): **C-09, C-11 and C-12** with a tare of 214 g, **D-03 and D-05** with a tare of 1.850 kg, plus one out-of-service container, **C-13**, so the refusal can be shown. Tags are `CT-` plus the id.

No new dependencies.

### Requirements and Stories Implemented
FR-10 (container and tare), supporting FR-09 and FR-24 later. Unit 003 story 004.

### APIs Involved
- **WeighingMS API (new):** `GET /containers/:idOrTag` returning the id, type, tag and tare in milligrams. Errors: `CONTAINER_NOT_FOUND` (404) and `CONTAINER_OUT_OF_SERVICE` (409).
- **Dummy APIs:** none. The scan of a container tag arrives from the scanner (unit 006); here the tag is just a value passed in. External: MongoDB via Prisma.

### Dependencies
- Bolt 001 (the `Quantity` type for tare): merged. Bolt 003 (signed-in check): merged.
- Nothing new to install.

### Technical Approach
- **Test-first**, in-memory repository.
- **Tare is a validated quantity** from the shared kernel; a stored value that is not a whole number of milligrams is rejected on read.
- **Lookup tries the id first, then the tag.** Ids and tags do not overlap in the seed; the service refuses ambiguous data.
- **Out-of-service is data**: there is no screen or API to change it (container maintenance screens are out of scope).
- **Parallel work:** the schema addition and the app wiring overlap with bolts 004 and 005; resolved when merging. The construction log for unit 003 is created by bolt 005; this bolt adds its rows after that bolt lands.

### Decisions Requested at This Checkpoint
1. **Tag naming.** Seed tags are `CT-` plus the id (for example `CT-C-12`). This is training data, not a real label standard.
2. **Container types.** `BUCKET` for the small containers, `DRUM` for the large ones, `BAG` unused in the seed. Say if the mockup suggests different names.

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages; asked separately.
3 - **`prisma:generate`, `db:push`, `pnpm test:db`** and the seed command: need the running MongoDB.
4 - **Type check, lint and format check.**

### Acceptance Criteria
- [ ] Looking up a seeded id or tag returns the container and its tare in milligrams (214,000 for C-12; 1,850,000 for D-03)
- [ ] An unknown id or tag is refused with `CONTAINER_NOT_FOUND`
- [ ] A container marked out of service is refused with `CONTAINER_OUT_OF_SERVICE`
- [ ] A stored tare that is not a valid quantity is refused rather than used
- [ ] The route needs a signed-in user (401 otherwise)
- [ ] The seed creates six containers and can be run twice without duplicates
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- The same container used for two components is allowed (assumption A-6: one container per component by default).
- Overlap with bolts 004 and 005 on the schema and the app wiring.

### Out of Scope
Choosing or confirming a container in the weighing flow (unit 009), container maintenance screens, tare by weighing the empty container.
