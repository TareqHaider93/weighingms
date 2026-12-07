# WeighingMS

Assisted dyestuff weighing station for an RMG dyeing department. The operator selects a batch, is guided through each
chemical on the automatically selected scale, confirms only valid weights, and the result is recorded, written back to
the production system and printed. It guides weighing; it does not control dispensing.

The real OrgaTEX, scales, scanner and printer are not available, so the product runs against **Dummy services**
behind adapter interfaces.

## How this repository is built

AI-DLC with [specs.md](https://specs.md): intent, requirements, units, stories and bolts live in `memory-bank/`; the
source documents are in `docs/`; step evidence is in `evidence/`. Construction runs one approved bolt at a time.

## Layout

```text
src/shared   shared types and pure weighing logic (workspace package @weighingms/shared)
src/api      Express API and, later, src/api/dummy-services (own entry point)
src/web      React + Vite operator terminal
bruno/       Postman collection for the API (import into Bruno Desktop)
tests/       integration tests (tests/database needs Docker)
playwright/  end-to-end tests (added by a later bolt)
```

## Prerequisites

Node.js 24.11 or newer, pnpm, and Docker (for the local MongoDB).

## Commands

```bash
pnpm install                      # install dependencies
cp .env.example .env              # local settings (no secrets)

pnpm test                         # unit tests (shared + api)
pnpm test:coverage                # unit tests with coverage thresholds
pnpm lint                         # ESLint
pnpm format:check                 # Prettier
pnpm typecheck                    # TypeScript in every package

pnpm db:up                        # start MongoDB as a single-node replica set (Docker Compose)
pnpm --filter @weighingms/api prisma:generate
pnpm --filter @weighingms/api db:push
pnpm test:db                      # integration tests against the database
pnpm db:down                      # stop MongoDB

pnpm stack:start                  # bring the whole stack up (Mongo, dummies, API, web)
pnpm stack:status                 # what is listening
pnpm bruno:format                 # normalise the Postman collection and environment
```

MongoDB listens on port 27017. Everything Docker creates is named `weighingms-*`.

## The API collection

`bruno/` holds two Postman Collection v2.1 files. Import both into Bruno Desktop:

- `bruno/WeighingMS API.postman_collection.json` — the collection (13 folders, 51 requests)
- `bruno/local.postman_environment.json` — the `local` environment (23 variables)

Bruno Desktop's "Import Collection" reads the Postman format directly. The collection carries
its own bearer auth and the `local` environment holds the badge ids, PINs and base URL, so a
fresh import runs without editing anything.

`pnpm bruno:format` rewrites both files in a canonical shape; it is idempotent, so it is safe
to run after hand-editing a request.

## Standards

See `memory-bank/standards/` (tech stack, data stack, coding standards). Quantities are integer milligrams; names carry
their unit (`targetMg`). Business logic is written test-first.
