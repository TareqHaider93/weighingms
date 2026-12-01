---
stage: implement
bolt: 034-project-foundation
created: 2026-12-01T13:46:00Z
---

## Implementation Walkthrough: project-foundation

### Summary

The repository now has a working pnpm workspace with three packages (`shared`, `api`, `web`), strict TypeScript, ESLint, Prettier and Vitest, plus a Docker Compose file for the local MongoDB replica set. The API has the shared error type, a global error handler, a redacting structured logger, validated configuration, a database health check, a protected-record guard, repository interfaces, a Prisma client factory and an Express app with `GET /health`. All of it was written test-first; the unit suite passes and the shared code is fully covered. The database-backed checks (replica set, transaction, immutability against a real database) are written but run in Stage 3, because they need Docker.

### Structure Overview

- The root holds the workspace, tooling and local-stack configuration. Each package under `src/` has its own manifest, TypeScript configuration and test configuration.
- `src/shared` holds only pure code that both the API and the web app may use. For now that is the application error type and the standard error response shape.
- `src/api` is organised by concern: configuration, logging, errors, persistence and the HTTP app. `main.ts` only wires these together and starts the server. The folder for the dummy services is deliberately not created yet (bolt 007).
- `src/web` is a placeholder app that proves the React and Vite toolchain installs and type-checks. Bolt 019 replaces it.
- The `tests/` folder holds the Docker-gated database tests as their own Vitest project, run separately from the unit tests.

### Completed Work

**Repository root**

- [x] `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` - workspace, scripts, tooling versions; install scripts allowed only for Prisma and esbuild
- [x] `tsconfig.base.json` - strict base shared by every package
- [x] `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig` - the agreed lint and format rules
- [x] `.gitignore`, `.gitattributes` - dependency, build and `.env` exclusions; LF line endings everywhere
- [x] `.env.example` - local settings with no secrets (a local `.env` copy exists, git-ignored)
- [x] `docker-compose.yml` - MongoDB as a single-node replica set, named `weighingms-*`, with a health check that starts the replica set
- [x] `vitest.config.ts` - projects `shared`, `api` and the Docker-gated `db`
- [x] `README.md` - setup and the exact commands; `playwright/.gitkeep` - reserved folder for the end-to-end bolt

**`src/shared`**

- [x] `package.json`, `tsconfig.json`, `vitest.config.ts` - package setup with 100% coverage thresholds
- [x] `src/errors/app-error.ts` and its test - typed application error and the standard error response
- [x] `src/index.ts` - the package's single public entry point

**`src/api`**

- [x] `package.json`, `tsconfig.json`, `vitest.config.ts`, `prisma.config.ts` - package setup; 90% coverage thresholds
- [x] `prisma/schema.prisma` - MongoDB datasource and two probe models used only to prove transactions and immutability
- [x] `src/config/config.ts` and its test - validated environment configuration, reports every problem and never echoes values
- [x] `src/logging/logger.ts` and its test - structured logging with redaction of PINs, passwords, tokens and authorization data
- [x] `src/errors/error-handler.ts` and its test - maps errors to the standard response; unknown errors become a generic 500
- [x] `src/persistence/health.ts` and its test - database health with a timeout
- [x] `src/persistence/protected-records.ts` and its test - the guard that refuses updates and deletes on protected models, plus the Prisma extension that applies it
- [x] `src/persistence/repository.ts` - repository interfaces that business logic depends on
- [x] `src/persistence/prisma-client.ts` - client factory with the guard applied
- [x] `src/app.ts` and its test - Express app with request logging and ids, `GET /health` and error responses
- [x] `src/main.ts` - server start and shutdown wiring

**`src/web`**

- [x] `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx` - placeholder app

**`tests`**

- [x] `vitest.config.ts` and `database/replica-set.integration.test.ts` - the Docker-gated project and its tests (written, not yet run)

### Key Decisions

- **Prisma 6.19.3 instead of 7.x (decision DS-1).** Prisma 7 does not support MongoDB. The data-stack standard was amended with your approval.
- **TypeScript pinned to 6.0.3.** `typescript-eslint` 8.74 requires TypeScript below 6.1, so the newest registry version (7.0.2) was not used.
- **Immutability is enforced by a client extension, not by convention.** The guard throws a typed `RECORD_IMMUTABLE` error before the database is touched. It does not cover raw database commands, so repositories must never expose them.
- **Logging scrubs fields, not message text.** Redaction works on named fields. Free-text error messages are not scanned.
- **One `.env` at the repository root**, read by the API, the Prisma configuration and the database tests. The database tests use Node's built-in loader instead of adding a dependency.
- **Web package is a placeholder** so the toolchain is proven now and bolt 019 starts from a working base.

### Deviations from Plan

- **Environment variable name:** `.env.example` uses `DATABASE_URL`, not `MONGODB_URI`, because Prisma reads that name.
- **Install scripts:** pnpm 12 ignored the `onlyBuiltDependencies` key. It was replaced by `allowBuilds`, written by `pnpm approve-builds` for exactly `@prisma/client`, `@prisma/engines`, `prisma` and `esbuild`, with your approval.
- **Prettier line width:** my first drafts used 120-column lines; the standard says Prettier defaults (80), so all new files were reformatted. `pnpm-workspace.yaml`, `evidence/` and the local workbook file are excluded from Prettier.
- **Dotenv in the database test** was replaced by Node's `process.loadEnvFile()` to avoid a dependency outside any package.
- **Implemented directly on the bolt branch**, as stated in the plan, not in a worktree.

### Dependencies Added

- [x] Root dev: `typescript` 6.0.3, `eslint` 10.16.0, `typescript-eslint` 8.74.0, `@eslint/js` 10.0.1, `eslint-plugin-react-hooks` 7.1.1, `prettier` 3.10.1, `vitest` 5.1.2, `@vitest/coverage-v8` 5.1.2, `@types/node` 24.19.4 - the agreed tooling
- [x] `api`: `express` 5.3.0, `pino` 10.4.0, `pino-http` 11.0.0, `@prisma/client` 6.19.3, `dotenv` 18.0.10 - server, logging, persistence, environment loading
- [x] `api` dev: `prisma` 6.19.3, `supertest` 7.3.2, `@types/express` 5.0.6, `@types/supertest` 7.2.1, `pino-pretty` 13.2.0, `tsx` 4.23.15 - client generation, HTTP tests, readable development logs, running TypeScript
- [x] `web`: `react` and `react-dom` 19.3.1; dev `vite` 8.4.0, `@vitejs/plugin-react` 6.3.0, `@types/react` 19.3.3, `@types/react-dom` 19.3.0 - placeholder app

### Developer Notes

- Checks run in Stage 2 and passed: 59 unit tests, 100% statement, branch, function and line coverage, type check in all three packages, ESLint, Prettier.
- Not yet run, by design: anything needing Docker (`docker compose up`, `prisma db push`, `pnpm test:db`). These are the Stage 3 acceptance checks for the replica set, the transaction, and immutability against a real database.
- `pnpm test` runs only the `shared` and `api` unit projects; `pnpm test:db` runs the database project.
- The generated Prisma client lives in `src/api/generated/` and is git-ignored; run the client generation command after a fresh install.
- If Prisma errors ever contain a connection string, the logger will print it; avoid logging raw database errors without scrubbing them.
