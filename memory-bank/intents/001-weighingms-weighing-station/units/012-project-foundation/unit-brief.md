---
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: complete
created: '2026-12-01T13:09:30Z'
updated: '2026-12-01T13:08:48Z'
---

# Unit Brief: Project Foundation

## Purpose
The base every other unit builds on: the pnpm workspace, strict TypeScript and quality tooling, the local MongoDB stack, the database connection pattern, and the shared error and logging conventions. Added after Inception, at Construction Step 13, because no bolt created this scaffolding (decision U-3).

## Scope
### In Scope
- pnpm workspace under `src/` with the `shared`, `api` and `web` packages; `tests/` and `playwright/` folders
- Strict TypeScript, ESLint (typescript-eslint strict, React hooks, no console in production code), Prettier, Vitest configuration
- Docker Compose with MongoDB as a single-node replica set; example environment file
- Prisma connection and health check; base repository pattern; protected (immutable) record helper
- `AppError`, global Express error handler, pino logging with redaction
### Out of Scope
- Any weighing logic, domain schemas (each unit adds its own), the Dummy services, CI pipelines, production deployment

## Assigned Requirements
| Requirement | Summary | Priority |
|-------------|---------|----------|
| NFR-14 | Test-first development and end-to-end test readiness | Must |
| NFR-15 | Structured logs; diagnosable failures | Must |
| NFR-05, NFR-06 | Immutable and durable records (the base pattern) | Must |
| NFR-09 | No PIN or token in logs (redaction) | Must |

No FR is owned here; it is infrastructure that all FRs depend on. The 47-FR mapping is unchanged.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Workspace | The monorepo layout | packages shared, api, web; tests; playwright |
| AppError | Typed application error | code, message, details, status |
| Repository base | Persistence boundary pattern | interface per aggregate, Prisma implementation |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| Health check | Database connectivity | none | ok or unavailable |
| Error handling | Convert errors to the standard response | AppError or unknown | `{ error: { code, message, details } }` |

## Story Summary

- **Total Stories**: 4
- **Must Have**: 4
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [x] **001-workspace-and-tooling**: workspace and tooling - Must - Complete
- [x] **002-local-stack-with-docker-compose**: local stack with docker compose - Must - Complete
- [x] **003-database-connection-and-repository-base**: database connection and repository base - Must - Complete
- [x] **004-error-and-logging-conventions**: error and logging conventions - Must - Complete

## Dependencies
### Depends On
None.
### Depended By
Every other unit. Bolts 001-weighing-rules and 003-operator-and-audit (the first of their units) wait for it.
### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| Node, pnpm, Docker | Tooling | Installation and Docker start need your approval at the time |

## Technical Context
- Standards: tech-stack, data-stack, coding-standards in `memory-bank/standards/`.
- Dummy services (unit 004) live in `src/api/dummy-services` with their own entry point (decision U-2); this unit leaves room for it.

## Constraints
- Dependency installation, builds, Docker and test runs need your approval (global rule).
- No secrets in the repository; only an example environment file.

## Success Criteria
### Functional
- [ ] The workspace lists `shared`, `api` and `web`
- [ ] MongoDB starts as a replica set and a transaction is accepted
- [ ] A domain error returns the standard response; secrets are redacted in logs
### Non-Functional
- [ ] Strict TypeScript and lint rules as in the coding standard
### Quality
- [ ] A sample test proves the Vitest setup

## Planned Bolts

- **034-project-foundation** (Simple): 001-workspace-and-tooling, 002-local-stack-with-docker-compose, 003-database-connection-and-repository-base, 004-error-and-logging-conventions. Project foundation: workspace and tooling, local MongoDB replica set, database connection and repository base, error and logging conventions.

## Notes
Created by replan (decision U-3). The first bolt in the build order.
