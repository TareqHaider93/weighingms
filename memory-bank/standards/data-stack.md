# Data Stack

## Overview
MongoDB, running in Docker Compose as a single-node replica set, accessed from the Express API through Prisma behind repository classes. Weighing records are stored as self-contained, immutable snapshots, and all quantities are stored as integer milligrams.

## Database
MongoDB, running in Docker Compose as a single-node replica set.

Weighing records are self-contained snapshots of target, tolerance, scale, lot and operator (BRD section 9.2), which suits documents. Quantities are stored as integer milligrams, so there is no floating-point arithmetic (BRD NFR-16). The single-node replica set makes multi-document transactions available, for example saving a confirmed weighing together with its sync entry. Self-hosted through Docker, so no managed service (Atlas) is required.

## ORM / Database Client
Prisma, pinned to **6.19.3** (the latest 6.x release). **Amended 2026-12-01 (decision DS-1):** this standard first said "7.x", but Prisma ORM 7 does not support MongoDB (its own quickstart says MongoDB support is "coming" and tells MongoDB users to stay on 6.19). Prisma 8 supports MongoDB but is still a release candidate, so it is not used. Moving to Prisma 8 once it is stable is a planned follow-up, not part of this build.

Prisma generates a type-safe client from a single schema file, which fits the shared-types approach. It sits behind repository classes so business logic does not depend on it, and the dummy services can be replaced later. Because Prisma has no update hook like Mongoose, immutability of confirmed weighing records (BRD DR-02) is enforced in the repository layer or with a Prisma client extension that blocks update and delete on those records. Corrections are new records that reference the original.

Accepted limitations:
- No Prisma Migrate for MongoDB: schema and unique indexes are applied with `prisma db push`; there are no migration files, and data must be handled manually if a field changes.
- Composite IDs (`@@id`) and `autoincrement()` are not supported: IDs are ObjectIds or our own string IDs such as `B-24187`.
- A replica set is required (provided by Docker Compose).

## Decision Relationships
- MongoDB's multi-document transactions need a replica set, which the Docker Compose infrastructure choice in the tech-stack standard provides. Prisma also requires it.
- Integer-milligram storage works with TypeScript numbers (well within the safe integer range) and keeps arithmetic exact across API, UI and database.
- The repository layer is the integration boundary: swapping the persistence or the dummy services does not change business logic.
