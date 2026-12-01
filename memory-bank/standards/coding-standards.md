# Coding Standards

## Overview
Strict TypeScript across a pnpm workspace (React web app, Express API, shared package), formatted with Prettier and linted with ESLint. Development is test-driven: unit tests are required for all business logic and are written before the code. Quantities are integer milligrams and carry a unit suffix in their names.

## Code Formatting

**Tool**: Prettier
**Key Settings**:
- Defaults: 2-space indentation, semicolons, double quotes, 80-column lines, trailing commas as per Prettier defaults

**Enforcement**: on save in the editor and in CI. No pre-commit hook (kept out so commits are not slowed).

## Linting

**Tool**: ESLint with typescript-eslint and the React hooks rules
**Base Config**: typescript-eslint strict
**Strictness**: strict

**Key Rules**:
- `strict: true` in tsconfig: catches unsafe code before it runs. Quantities are integer milligrams, so type errors there would become wrong weights.
- No `any` (use `unknown`): keeps types honest at API and persistence boundaries.
- Unused variables are errors: removes dead code.
- No `console.log` in production code: use the logger.
- React hooks rules enabled: prevents stale-state bugs in the live-weight screen.

## Naming Conventions

| Element | Convention | Example |
|---------|------------|---------|
| Variables, functions | camelCase | `targetMg`, `classifyWeight` |
| Classes, interfaces, types | PascalCase, no `I` prefix | `WeighingRecord` |
| Constants | UPPER_SNAKE | `PRECISION_SCALE_MAX_MG` |
| React components | PascalCase | `WeighPanel` |
| Hooks | `use` + camelCase | `useLiveWeight` |
| Booleans | `is` / `has` / `can` prefix | `isWithinTolerance` |
| Event handlers | `handle…` in components, `on…` as props | `handleConfirm`, `onConfirm` |

**Quantities carry a unit suffix.** Every weight field names its unit, for example `targetMg`, `actualMg`, `toleranceMg`. Display values (g or kg) are formatted only at the screen edge. This guards against unit mix-ups such as the mockup's mixed grams and kilograms.

**File Naming**:
- Components: PascalCase (`WeighPanel.tsx`)
- Utilities and all other files: kebab-case (`tolerance-rules.ts`)
- Tests: same name as the file under test plus `.test.ts` / `.test.tsx`

## File Organization

**Pattern**: pnpm workspace under `src/`. The API is domain-driven; the web app is feature-based.

**Structure**:
```text
src/
  shared/    # shared types and quantity/tolerance/scale logic (workspace package)
  api/       # Express: domain/ application/ infrastructure/ (+ dummy services)
  web/       # React + Vite: features/ (batch-queue, weighing, ticket) + shared UI
tests/       # API and integration tests
playwright/  # end-to-end tests
```

**Conventions**:

- Tests: unit tests next to the code as `*.test.ts`; API/integration tests in `tests/`; end-to-end tests in `playwright/`.
- Types: shared API contract types live in `src/shared`; all other types sit beside the code that uses them.
- Index files: barrel `index.ts` only at each package's public entry point, not in every folder.

## Testing Strategy

**Framework**: Vitest (unit and API integration, with Supertest) and Playwright (end-to-end)
**Approach**: test-driven development (TDD). Each business rule starts as a failing test, then the minimum code to pass, then cleanup. This happens in the Implement stage of every bolt.
**Coverage Target**: unit tests are required for all business logic. Business logic means `src/shared` (quantity conversion, scale selection, tolerance classification), the `src/api` domain and application layers (weighing rules, component progression, overshoot handling, record immutability) and non-JSX `src/web` feature logic (hooks, state machines, selectors).
- 100% statements and branches on `src/shared` and the `src/api` domain layer
- 90% on the `src/api` application layer and `src/web` feature logic
- No numeric gate on infrastructure or JSX glue code
- Tolerance tests must include the boundary cases (for example target 94.0 g, tolerance 0.5 g: 93.4 fails, 93.5 / 94.0 / 94.5 pass, 94.6 fails)

**Test Types**:

| Type | Tool | When to Use |
|------|------|-------------|
| Unit | Vitest | All business logic; written first (TDD) |
| API / integration | Vitest + Supertest | Endpoints and the dummy services, called over HTTP |
| End-to-end | Playwright | The complete workflow in a browser |

**Conventions**:

- Test naming: describe behaviour, for example `accepts a weight on the lower tolerance boundary`
- Test structure: Arrange-Act-Assert
- Mock strategy: only at real boundaries. The dummy OrgaTEX, scale, scanner and printer services are the boundaries, so tests call them over HTTP instead of mocking `fetch`
- Test data: factory functions for batches and recipes, seeded from the B-24187 scenario

**Running tests (human gate)**: AI agents must ask before running any test or build. For unit tests, the user's approval of a bolt's plan (Checkpoint 5) covers running the Vitest unit tests during that bolt, provided the plan states this. Playwright runs, builds, Docker, dependency installs and dev servers always need a separate request.

## Error Handling

**Pattern**: throw typed errors in the API; return expected outcomes as values.

**Custom Errors**: yes. `AppError` with a machine-readable code, a message and optional details. One global Express error handler converts them to responses. Expected outcomes such as underweight and overweight are returned as values, not thrown. The React UI uses an error boundary plus per-request error states.

**API Errors**: `{ "error": { "code": "WEIGHT_OUT_OF_TOLERANCE", "message": "...", "details": {} } }` with matching HTTP status codes (400, 404, 409, 503 and so on). Stack traces appear only in development. Operator-facing messages are separate from technical details, which go to the logs.

**Fail-safe**: if the scale or OrgaTEX is unavailable, the UI shows a clear state and blocks confirmation instead of continuing with a stale value (BRD IR-13).

## Logging

**Tool**: pino (with pino-http for request IDs)
**Format**: structured JSON in production; pretty-printed in development

**Levels**:

| Level | Usage |
|-------|-------|
| error | Something failed and needs attention |
| warn | Something unexpected, but handled |
| info | Significant business events (confirmed weighing, batch completed) |
| debug | Detailed technical information, development only |

**Rules**:

- Always log: each API request (method, path, status, duration, request ID), sign-ins, each confirmed weighing, integration failures with enough detail to diagnose without access to OrgaTEX (BRD IR-09)
- Never log: PINs, session tokens, hashed credentials (pino redaction enabled)
- Logs are not the audit trail. Audit events (overrides, scale reselection, reprints) are stored as records in MongoDB (BRD NFR-13).
