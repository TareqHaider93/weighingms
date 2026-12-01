---
stage: plan
bolt: 034-project-foundation
created: 2026-12-01T13:16:30Z
---

## Implementation Plan: project-foundation

### Objective
Create the base every other bolt builds on: a pnpm workspace (`shared`, `api`, `web`) with strict TypeScript and the agreed quality tooling; a one-command local MongoDB replica set in Docker Compose; the Prisma connection with a health check, a repository base pattern and a protected-record helper; and the shared `AppError`, global error handler and redacting pino logger. No weighing logic is built here.

### Stories in Scope
- **001-workspace-and-tooling** (Must): workspace, strict TypeScript, ESLint, Prettier, Vitest. Traces to NFR-14.
- **002-local-stack-with-docker-compose** (Must): MongoDB single-node replica set via Compose. Traces to NFR-06.
- **003-database-connection-and-repository-base** (Must): Prisma connection, health, repository base, protected-record helper. Traces to NFR-05, NFR-06.
- **004-error-and-logging-conventions** (Must): `AppError`, global handler, pino redaction. Traces to NFR-09, NFR-15.

No FR is owned by this bolt (decision U-3). The 47-FR mapping is unchanged.

### Deliverables

What will change and which files will be created (nothing existing is modified except `bolt.md`, `construction-log.md` and, at completion, the story and unit statuses):

**Repository root**
- `package.json`, `pnpm-workspace.yaml` (packages `src/*`), `pnpm-lock.yaml` (generated at install)
- `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, unused locals and parameters are errors)
- `eslint.config.mjs` (typescript-eslint strict, React hooks rules for `web`, `no-console` for production code, no `any`)
- `.prettierrc.json`, `.prettierignore`, `.editorconfig`
- `.gitignore` (dependencies, build output, `.env`, coverage), `.gitattributes` (`* text=auto eol=lf`, to stop the CRLF warnings seen on every commit)
- `.env.example` (no secrets): `MONGODB_URI`, `API_PORT=4000`, `DUMMY_PORT=4100`, `LOG_LEVEL`, `NODE_ENV`
- `docker-compose.yml` (project `weighingms`; service `mongo`, container `weighingms-mongo`, volume `weighingms-mongo-data`, port 27017, replica set `rs0`, health check that initiates the replica set)
- `vitest.config.ts` (projects `shared`, `api`; coverage with v8)
- `README.md` (setup and the exact commands), `tests/` and `playwright/` folders with a placeholder file each

**`src/shared`** (`@weighingms/shared`)
- `package.json`, `tsconfig.json`, `vitest.config.ts` (100% thresholds for this package)
- `src/index.ts` (public entry, the only barrel)
- `src/errors/app-error.ts` and `src/errors/app-error.test.ts`: `AppError` (code, message, details, HTTP status) and the standard `ErrorResponse` shape `{ error: { code, message, details } }`

**`src/api`** (`@weighingms/api`)
- `package.json`, `tsconfig.json`, `vitest.config.ts`
- `prisma/schema.prisma` (MongoDB datasource, client generator, one `HealthProbe` model used only by health and transaction checks)
- `src/config/config.ts` + `.test.ts`: validated environment parsing
- `src/logging/logger.ts` + `.test.ts`: pino with redaction of PIN, token, authorization and password fields; JSON in production, pretty in development
- `src/errors/error-handler.ts` + `.test.ts`: Express error middleware (AppError to its status; unknown errors to a generic 500; no stack trace in production)
- `src/persistence/prisma-client.ts`: the Prisma client factory
- `src/persistence/repository.ts`: the base repository interface that business logic depends on
- `src/persistence/protected-records.ts` + `.test.ts`: the guard that rejects update and delete on protected models, and the Prisma client extension that uses it
- `src/persistence/health.ts` + `.test.ts`: database health check (ok or unavailable)
- `src/app.ts` + `.test.ts`: `createApp` (JSON, request logging with request id, `GET /health`, error handler)
- `src/main.ts`: starts the server (not unit tested)

**`src/web`** (`@weighingms/web`)
- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx` (placeholder only; bolt 019 builds the real shell)

**Tests that need Docker (opt-in, `RUN_DB_TESTS=1`)**
- `tests/database/replica-set.integration.test.ts`: a multi-document transaction is accepted; health reports ok; a protected record cannot be updated or deleted

### Requirements and Stories Implemented
NFR-14 (test-first, tooling), NFR-15 (structured logs), NFR-09 (no PIN or token in logs), NFR-05 and NFR-06 (immutable and durable records: base pattern only). Stories 001 to 004 of unit 012. Decision U-2 is respected by leaving `src/api/dummy-services` for bolt 007.

### APIs Involved
- **WeighingMS API**: `GET /health` (new), and the standard error response format used by every later endpoint.
- **Dummy APIs**: none in this bolt.
- External: MongoDB via Prisma, and Docker for the local database.

### Dependencies
Versions are the latest stable at install time and are recorded in the walkthrough; if a peer-dependency conflict appears (see Risks) I pin the last compatible version and record why.

- Dev, root: `typescript`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `prettier`, `vitest`, `@vitest/coverage-v8`: the agreed tooling
- `src/api`: `express`, `pino`, `pino-http`, `@prisma/client` and `prisma` pinned to **6.19.3** (data-stack standard, amended by decision DS-1), dev `supertest`, `@types/*`: server, logging, persistence, HTTP tests
- `src/web`: `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `@types/react*`: placeholder app only
- Docker image `mongo` (version 7): the local database
- Nothing is added to `src/shared` at run time

### Technical Approach
- **Test-first** (coding standard). Order: `AppError` test, then `AppError`; redaction test, then logger; handler test, then handler; protected-record guard test, then guard; config test, then config; health test, then health and `createApp`. Configuration files are written alongside; they have no business logic to test first.
- **Implementation location.** The plan said bolts are built by a subagent in its own worktree. For this first bolt I propose implementing **directly on `bolt/034-project-foundation` in this session**: there is no parallel work yet, and installs, Docker and test runs each need your approval, which a subagent cannot obtain. Later bolts use worktrees.
- **Quality.** Strict TypeScript, no `any`, quantities and names follow the coding standard. Barrel files only at package entry points.
- **Database.** Single-node replica set `rs0`; clients connect with `directConnection=true`, so the replica-set host name inside the container does not matter. The Prisma schema is applied with `db push` (no migrations, data-stack standard). Prisma 6.19 specifics (the `prisma-client` generator output path, `prisma.config.ts`, `engine: "classic"`) follow the Prisma 7-era MongoDB quickstart, which the docs say to use with 6.19.3.
- **Isolation from your other Docker resources.** All resources are named `weighingms-*`; the plan never touches the existing `dapr_*` containers or the other images, and never runs prune commands.

### Commands That Need Your Approval
Per your rules, I ask at the moment each is needed and state the reason. Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`, excluding the Docker tests): covered by approving this plan, because the plan states it. Run during implementation to confirm each red-green step.
2 - **`pnpm install`**: downloads the packages above; needed before any test can run. Asked separately.
3 - **`pnpm prisma generate`**: creates the Prisma client; may download engine files. Asked separately.
4 - **Type check and lint** (`tsc --noEmit`, `eslint`, `prettier --check`): compile-type commands; asked separately.
5 - **`docker compose up -d`** and pulling the `mongo:7` image: starts MongoDB; the image is not present locally. Asked separately.
6 - **`pnpm prisma db push`** and the Docker-gated integration tests: need the database; asked separately.

### Acceptance Criteria
- [ ] The workspace lists `shared`, `api` and `web`
- [ ] `strict` is on, `any` is rejected, and lint, format and test commands are defined
- [ ] No secret is committed; `.env` is ignored; only `.env.example` exists
- [ ] `docker compose up` starts MongoDB as a replica set that reports healthy
- [ ] A multi-document transaction is accepted by the database
- [ ] The health check reports ok when the database is up and unavailable when it is not
- [ ] A protected record cannot be updated or deleted through the Prisma extension
- [ ] A domain error returns `{ error: { code, message, details } }` with its HTTP status; an unknown error returns a generic 500 and no stack trace in production
- [ ] Each request is logged with method, path, status, duration and request id; PINs, tokens and passwords are redacted
- [ ] Unit tests for `AppError`, the handler, the logger redaction, the guard, the config and the health check pass, with 100% coverage on `src/shared`

### Risks and Open Points
- **Very new tool versions.** The registry shows TypeScript 7, ESLint 10, Vitest 5, Vite 8 and React 19. **Found and resolved before installing:** `typescript-eslint` 8.74 requires TypeScript below 6.1, so TypeScript is pinned to **6.0.3** (not 7.0.2). Other peer ranges checked: Vitest 5 and `@vitest/coverage-v8` 5 are consistent with Vite 8 and Node 24; `@vitejs/plugin-react` 6 needs Vite 8; ESLint 10 is accepted by `typescript-eslint` and `eslint-plugin-react-hooks`. If installation reveals another conflict, I pin the last compatible version, record it, and tell you.
- **Prisma 7 does not support MongoDB** (decision DS-1, 2026-12-01). Found while preparing Stage 2: the Prisma 7 MongoDB quickstart says to use 6.19.x. You approved **Prisma 6.19.3**. The data-stack standard is amended accordingly. My earlier statement that Prisma 7 supports MongoDB was wrong.
- **Docker image download.** About a few hundred MB; needs network and your approval.
- **Windows line endings.** `.gitattributes` fixes the working tree to LF; existing files may show a one-time line-ending change in the diff.

### Out of Scope
Weighing logic, domain schemas (each unit adds its own), the Dummy services, the API and dummy containers in Compose, Playwright setup (installed at the end-to-end bolt, with browser downloads needing approval), CI.
