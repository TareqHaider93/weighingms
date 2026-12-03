---
stage: plan
bolt: 005-station-configuration
created: 2026-12-01T15:29:00Z
---

## Implementation Plan: station-configuration (bolt 005: scales, rules and defaults as data)

### Objective
Hold, as data, everything the weighing rules need so that equipment changes never need a code change: the two scales, the scale-selection threshold, the "approaching" percentage and the default tolerance per scale. Supervisors can change them and the next evaluation uses the new values.

### Stories in Scope
- **001-scale-and-rule-configuration** (Must), FR-47: the Precision Scale (3 kg, 0.1 g, 4 decimals) and the Heavy-Duty Scale (32 kg, 1 g, 3 decimals), the 3 kg threshold and the 10% approaching percentage are seeded and readable in milligrams; nothing is hard-coded outside seed data.
- **002-configuration-updates-without-redeploy** (Must), FR-47, NFR-11: changing the threshold takes effect on the next evaluation without a restart; invalid values are rejected.
- **003-default-tolerance-per-scale** (Must), FR-47, FR-19: a default tolerance per scale (percentage with an absolute minimum), about 0.5% from the mockup, changeable.

### Deliverables

**`src/api/prisma/schema.prisma`** (modified): `ScaleDefinition` (id, name, capacity, resolution, display decimals, calibration due date), `RuleConfiguration` (one record: threshold, approaching percentage, which scale is the small and which the large one) and `DefaultTolerance` (per scale: percentage in basis points, minimum).

**`src/api/src/configuration/`** (new)
- `configuration-repository.ts`: read the whole configuration; replace it atomically
- `configuration-service.ts` + `.test.ts`: `getRuleConfiguration` (builds and **validates** it through the shared kernel's factories, so a bad stored value is rejected at the boundary) and `updateConfiguration` (builds the whole new configuration first and saves only if it is valid)
- `configuration-routes.ts` + `.test.ts`: `GET /config` (any signed-in user) and `PUT /config` (supervisor only), with input validation
- `seed-configuration.ts` + `.test.ts`: the training configuration; safe to run twice
- `seed-configuration-cli.ts`: seed command; `prisma-configuration-repository.ts`; `testing/in-memory-configuration-repository.ts`

**`src/api/src/app.ts`, `main.ts`** (modified): mount the routes, create the service. **`package.json`**: a `seed:configuration` script.

**`tests/database/configuration.integration.test.ts`** (new, Docker): the seeded configuration reads back in milligrams; a threshold change applies on the next read with no restart; an invalid update changes nothing.

No new dependencies.

### Requirements and Stories Implemented
FR-47, FR-19 (default tolerance), NFR-11. Unit 003 stories 001, 002 and 003. The container master (story 004) is bolt 006.

### APIs Involved
- **WeighingMS API (new):** `GET /config` and `PUT /config` (supervisor only), all quantities in milligrams and percentages in basis points.
- **Dummy APIs:** none. External: MongoDB via Prisma.

### Dependencies
- Bolt 001 (profiles, rule factories): merged. Bolt 003 (sessions and role guard): merged.
- Bolt 002 defines how a default tolerance is used. This bolt stores the same two values (percentage in basis points, minimum in milligrams), so the two fit together without waiting for each other.
- Nothing new to install.

### Technical Approach
- **Test-first**, with an in-memory repository.
- **Validation reuses the kernel.** A configuration is valid only if the shared factories accept every scale and the selection rule. Nothing about scale rules is re-implemented here.
- **Atomic update.** The new configuration is built and validated in full, then replaced in one transaction, so a failed update leaves the old one intact.
- **No cache in this bolt.** The configuration is read from MongoDB each time (a few milliseconds locally). It is always correct, even with more than one API process; a cache can be added if a measurement shows a need.
- **Stored whole numbers are 32-bit.** MongoDB integers in Prisma are 32 bit, so a stored quantity is limited to about 2,147 kg. That is far above any scale here; larger values are rejected on write.
- **Parallel work:** the schema and app wiring overlap with bolts 004 and 006; resolved when merging.

### Decisions Requested at This Checkpoint
1. **The 4 kg example.** Story 002 changes the threshold from 3 kg to 4 kg and expects a 3.5 kg target to use the Precision Scale. The kernel (bolt 001) rejects a threshold above the Precision Scale's capacity, so the update must **also raise the Precision capacity** (equipment change), and the test does exactly that. A threshold-only change is refused with a clear message.
2. **Who can change it.** Configuration is editable through the API by supervisors only; there is no screen for it (out of scope).
3. **Changes are logged, not audited.** A configuration change is written to the application log (who, what changed) but is not an audit event, because the audit types are fixed to override, quit, reprint and calibration block.

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages; asked separately.
3 - **`prisma:generate`, `db:push`, `pnpm test:db`** and the seed command: need the running MongoDB.
4 - **Type check, lint and format check.**

### Acceptance Criteria
- [ ] A fresh database seeded with the training configuration reads back the Precision and Heavy-Duty scales, the 3 kg threshold and the 10% approaching value, all in milligrams
- [ ] The source code contains no scale capacity and no threshold outside the seed data
- [ ] Changing the threshold together with the Precision capacity makes a 3.500 kg target a Precision weighing on the next read, with no restart
- [ ] A negative value, a capacity below the threshold, or a threshold above the Precision capacity is rejected and the stored configuration is unchanged
- [ ] The default tolerance per scale is seeded near 0.5% with an absolute minimum, can be changed, and the change applies on the next read
- [ ] `PUT /config` is refused for an operator and allowed for a supervisor
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- The seed percentages (about 0.5%) are placeholders taken from the mockup (assumption A-8).
- Overlap with bolts 004 and 006 on the schema and the app wiring.

### Out of Scope
The container master (bolt 006), a configuration screen, calibration status handling (unit 006), per-dyestuff tolerance rules (open question UQ-4).
