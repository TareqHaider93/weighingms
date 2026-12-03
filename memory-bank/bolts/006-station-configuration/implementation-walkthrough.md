---
stage: implement
bolt: 006-station-configuration
created: 2026-12-01T16:20:00Z
---

## Implementation Walkthrough: station-configuration (bolt 006: container master and lookup)

### Summary

The API can now look up a container by its id or its scanner tag and return its tare in milligrams. An unknown container, an out-of-service container and bad stored data are each refused with a clear error. The route needs a signed-in user. The training containers can be added with a seed command. The work was written test-first. The unit tests passed in the implementing agent's run; the type check, lint, format check, Prisma and database checks have not been run (Stage 3, each needs your approval).

### Structure Overview

- A new `containers` folder in the API, shaped like the `auth` folder: a container shape, a repository interface, a service that holds the rules, the HTTP route, a seed and the Prisma and in-memory repositories.
- The service depends only on the repository interface, so it is unit-tested with the in-memory version. The Prisma version is separate and is exercised only by the Docker test.
- The application factory takes an optional container service. The `/containers` route is mounted only when both the auth service and the container service are given, so the route can always require a signed-in user.

### Completed Work

- [x] `src/api/src/containers/container.ts`, `container-repository.ts` - the container shape and the lookup interface
- [x] `src/api/src/containers/container-service.ts` and its test (10 tests) - lookup by id, then tag; refusals for unknown, out of service, ambiguous and invalid-tare data
- [x] `src/api/src/containers/container-routes.ts` and its test (12 tests) - `GET /containers/:idOrTag`, signed-in users only, input length check
- [x] `src/api/src/containers/seed-containers.ts` and its test (6 tests), `seed-containers-cli.ts` - the six training containers; existing ids are skipped so the seed can run twice and never overwrites edits
- [x] `src/api/src/containers/prisma-container-repository.ts`, `testing/in-memory-container-repository.ts` - the MongoDB and test versions
- [x] `src/api/prisma/schema.prisma` - the `Container` model and `ContainerType` enum (unique tag)
- [x] `src/api/src/app.ts`, `main.ts`, `package.json` - route mounting, service creation, the `seed:containers` script
- [x] `src/api/vitest.config.ts` - coverage exclusions for type-only, Prisma and CLI files (mirrors the auth module; not in the plan's file list)
- [x] `tests/database/containers.integration.test.ts` - Docker-backed test, written, not run

### Key Decisions

- **Lookup tries both the id and the tag in parallel and prefers the id.** When the id and the tag point at two different containers the request is refused as ambiguous rather than guessed.
- **Bad stored data is a server fault (500), not bad input.** A stored tare that is not a valid quantity gives `CONTAINER_TARE_INVALID` and ambiguous data gives `CONTAINER_AMBIGUOUS`. The plan named only the 404 and 409 codes.
- **The seed never overwrites.** A container that already exists, even if edited, is left alone.
- **Ids and tags are limited to 128 characters** on the route (400 `VALIDATION_ERROR`).
- **Tare is stored as a 32-bit integer** (about 2,147 kg at most), far above any container.

### Deviations from Plan

- Two extra error codes (`CONTAINER_TARE_INVALID`, `CONTAINER_AMBIGUOUS`), both 500.
- `src/api/vitest.config.ts` was edited for coverage exclusions.
- The plan's route description did not mention the 128-character limit.

### Dependencies Added

- None.

### Developer Notes

- Reported by the implementing agent: 28 new unit tests (3 files); the whole API project then ran 15 files and 142 tests, all passing. I did not re-run them myself, because that re-run was denied by the permission check; the figures will be confirmed in Stage 3.
- Coverage was not measured yet. The 90% target is checked in Stage 3.
- Not run: type check, ESLint, Prettier (formatting was done by hand, so Prettier may reformat some files), `prisma:generate`, `db:push`, the seed command and `pnpm test:db`.
- `prisma:generate` is needed first: the Prisma repository and CLI use `prisma.container`, which exists only in the regenerated client.
- Merge: the changes to `schema.prisma`, `app.ts`, `main.ts` and `package.json` are additive and overlap with bolts 004 and 005.
