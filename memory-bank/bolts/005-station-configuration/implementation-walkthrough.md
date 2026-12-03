---
stage: implement
bolt: 005-station-configuration
created: 2026-12-01T17:00:00Z
---

## Implementation Walkthrough: station-configuration (bolt 005: scales, rules and defaults as data)

### Summary

The two scales, the scale-selection threshold, the "approaching" percentage and the default tolerance per scale are now stored data, not code. They can be read by any signed-in user and changed by a supervisor through the API; the next read uses the new values with no restart. Every update is validated in full through the shared kernel's own factories before anything is saved, so an invalid change leaves the stored configuration untouched. The work was written test-first and the unit tests passed in the implementing agent's run. The type check, lint, format check, Prisma and database checks have not been run (Stage 3, each needs your approval).

### Structure Overview

- A new `configuration` folder in the API: stored types and a repository interface (`read` and `replace`), a service that holds the rules, the HTTP routes, a seed with its command, and the Prisma and in-memory repositories.
- **Validation reuses the shared kernel.** The service builds the configuration with `createScaleProfile` and `createScaleSelectionRule` and adds only the checks the kernel does not cover (see Key Decisions). Nothing about scale rules is re-implemented.
- **Update is merge, build, save.** The update is merged onto the stored configuration, the whole result is built and validated, and only then `replace` is called, in one database transaction.
- **Nothing is cached.** Each read goes to MongoDB, so a change applies on the next read even with more than one API process.
- The application factory takes an optional configuration service. `/config` needs the auth service; giving one without the other throws at start-up.

### Completed Work

- [x] `src/api/src/configuration/configuration-repository.ts` - stored types and the `read` and `replace` interface
- [x] `configuration-service.ts` and its test (32 tests) - read with validation, atomic update, change logging
- [x] `configuration-routes.ts` and its test (14 tests) - `GET /config` (signed in), `PUT /config` (supervisor only), strict body validation
- [x] `seed-configuration.ts` and its test (6 tests), `seed-configuration-cli.ts` - the training configuration; running it twice is safe and never overwrites
- [x] `prisma-configuration-repository.ts`, `testing/in-memory-configuration-repository.ts`, `testing/capturing-logger.ts` - the MongoDB version, the test version and a helper that reads pino output back (the helper is not in the plan)
- [x] `src/api/prisma/schema.prisma` - `ScaleDefinition`, `RuleConfiguration` (one record, id `station`) and `DefaultTolerance`
- [x] `src/api/src/app.ts`, `main.ts`, `package.json` - route mounting, service creation, the `seed:configuration` script
- [x] `src/api/vitest.config.ts` - coverage exclusions for the Prisma repository, interface and CLI (mirrors the auth module)
- [x] `tests/database/configuration.integration.test.ts` - Docker-backed test, written, not run

### Key Decisions

- **Decision 1 as planned.** A threshold above the Precision capacity is refused with `INVALID_CONFIGURATION` and a message that says to change the threshold and that capacity together. The 4 kg example works when both change in one update, and a 3.5 kg target then selects the Precision Scale on the next read.
- **Extra checks added on top of the kernel:** values above 2,147,483,647 are refused (MongoDB integers are 32-bit); basis points must be a whole number from 1 to 10,000; a default-tolerance minimum must be positive and not above the scale's capacity; every scale has exactly one default tolerance; the rule's scale ids must exist.
- **What a supervisor can change:** the threshold, the approaching percentage, each scale's name, capacity, resolution and display decimals, and each scale's default tolerance. They cannot change which scale is small or large, add or remove scales, or set the calibration due date (stored and returned, left to unit 006).
- **Seed values:** both scales as in the brief; threshold 3,000,000 mg; approaching 1000 basis points; default tolerance 50 basis points on both scales, with minimums of 200 mg (Precision, two steps) and 5,000 mg (Heavy-Duty, five steps). These minimums are placeholders (assumption A-8).
- **Changes are logged, not audited.** A successful change logs the operator id and each field's old and new value; a no-op update logs nothing.
- **Failure modes.** A missing or invalid stored configuration gives 503 `CONFIGURATION_UNAVAILABLE` (the invalid case is also logged at error level). A bad request body (unknown fields, wrong types, empty body, over-long text, more than 10 list items) gives 400 `VALIDATION_ERROR`.
- **Last write wins.** Two supervisors updating at the same instant could overwrite each other, which is accepted for a single station.

### Deviations from Plan

- The test helper `testing/capturing-logger.ts` was added.
- `src/api/vitest.config.ts` was edited for coverage exclusions.
- The integration test imports the shared package by relative path (`../../src/shared/src/index`) because `@weighingms/shared` does not resolve from `tests/`. It clears the three collections first and restores what was stored before when it finishes.
- The plan did not list the extra validation checks above or the 503 error code.

### Dependencies Added

- None.

### Developer Notes

- Reported by the implementing agent: the API and shared projects together ran 21 files and 306 tests, all passing; 88 are new configuration tests. A coverage run showed `configuration-service.ts` at 97% statements and 93.75% branches; the routes and seed files were not read from that run. I did not re-run any of it. Figures will be confirmed in Stage 3.
- Not run: type check, ESLint, Prettier (formatted by hand; no code line over 80 columns by script), `prisma:generate`, `db:push`, the seed command and `pnpm test:db`.
- The type check cannot pass until `prisma:generate` runs: the Prisma repository uses the `scaleDefinition`, `ruleConfiguration` and `defaultTolerance` accessors.
- Merge: the changes to `schema.prisma`, `app.ts`, `main.ts`, `package.json` and `vitest.config.ts` are additive and overlap with bolts 004 and 006.
- The unit 003 construction log was created at the start of this bolt; bolt 006's rows are added to it after this bolt merges.
