---
id: 001-workspace-and-tooling
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T13:08:48Z'
assigned_bolt: 034-project-foundation
implemented: true
---

# Story: 001-workspace-and-tooling

## User Story

**As a** developer
**I want** a pnpm workspace with the shared, api and web packages and the agreed quality tooling
**So that** every later bolt builds on the same strict, consistent base

## Acceptance Criteria

- [ ] **Given** a fresh clone, **When** the workspace is listed, **Then** it contains the `shared`, `api` and `web` packages
- [ ] **Given** TypeScript, **When** a package is compiled for type checking, **Then** `strict` is on and `any` is rejected by lint
- [ ] **Given** the lint and format configuration, **When** it is inspected, **Then** it matches the coding standard (Prettier defaults; strict typescript-eslint; React hooks rules; no console in production code)
- [ ] **Given** the repository, **When** it is inspected, **Then** dependency, build and local environment files are ignored by git and no secret is committed

## Requirements

- NFR-14

## UI/UX Impact

None.

## API Dependencies

- None

## Test Expectations

- The configured lint, format and test commands are defined and listed (running them needs approval)
- A sample unit test file proves the Vitest setup
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Coding standard: pnpm workspace under `src/` (shared, api, web), `tests/`, `playwright/`. Dependency installation needs your approval at the time (global rule).

## Dependencies

### Requires
- None

### Enables
- 012-project-foundation/002-local-stack-with-docker-compose
- 012-project-foundation/003-database-connection-and-repository-base
- 012-project-foundation/004-error-and-logging-conventions

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Different Node version | The required Node version is declared and checked |

## Out of Scope

- Application code; CI pipeline.
