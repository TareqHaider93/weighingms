# Tech Stack

## Overview
A TypeScript full-stack web application: a React single-page app for the operator terminal and an Express API that also hosts the dummy OrgaTEX, scale, scanner and printer services. MongoDB runs in Docker Compose for local and on-prem use.

## Languages
TypeScript (frontend and backend).

One language across UI, dummy APIs and tests gives shared API types between UI and services. It also gives one tested module for fixed-point quantity and tolerance logic (BRD NFR-16: no floating point for weights; quantities are stored as integer milligrams). Vitest and Playwright are TypeScript-native.

## Framework
- **Frontend:** React, built and served with Vite (single-page app). Unit tests with Vitest.
- **Backend:** Express (TypeScript).

All APIs live in one Express runtime. The UI is a login-only touchscreen terminal with no public pages, so no server-side rendering is needed. Vite produces a static bundle that Express or any web server can serve.

## Authentication
Badge ID + PIN, with a short-lived session token.

Operators and supervisors are stored in MongoDB with a role (OPERATOR, SUPERVISOR). A supervisor override or manual scale reselection requires a fresh supervisor PIN. PINs are stored hashed. The app depends on an identity interface so FCI's directory or SSO can replace it later (BRD assumption A-09).

## Infrastructure & Deployment
Docker Compose, local.

`docker compose up` starts MongoDB as a single-node replica set (so multi-document transactions are available) alongside the application. The app runs on localhost for development, demonstration and tests. The same containers can later run on the station computer (BRD: single on-site station). No cloud accounts or credentials are involved.

## Package Manager
pnpm, with a workspace for the web app, the API and a shared-types package.

## Decision Relationships
- TypeScript on both sides enables the shared-types package, which is the single source of truth for API contracts. That supports the integration boundary requirement: the dummy services can be replaced by real OrgaTEX, scale, scanner and printer integrations without changing business logic.
- The single-node MongoDB replica set (Docker Compose) is what makes transactional writes possible, for example saving a confirmed weighing together with its sync entry.
- The identity interface keeps Authentication replaceable without touching the rest of the API.
- The database choice (MongoDB) is recorded in the `data-stack` standard.
