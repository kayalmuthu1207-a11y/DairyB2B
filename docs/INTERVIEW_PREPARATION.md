# DairyLink interview preparation

## Thirty-second explanation

DairyLink is a full-stack portfolio MVP for direct B2B dairy procurement. It has an operational React landing page and role workspaces, a NestJS authentication and business API, Prisma/PostgreSQL models for identity and business operations, and a development-only demo repository that demonstrates the missing catalogue, stock, cart, order, payment, and delivery workflow.

Say clearly that the demo is browser-persistent development data, not a production database-backed transaction system.

## Architecture questions

**Why is there a demo repository?**

PostgreSQL is not yet populated with all PRD models, so a development adapter allows the complete intended workflow to be demonstrated without presenting fake API success. The adapter persists meaningful state and performs validation.

**How does the frontend switch repositories?**

The API module checks `import.meta.env.DEV` and `VITE_DEMO_MODE`. In development it can route operations to `demo-store.ts`; in production builds it uses real REST requests.

**Why keep demo data separate?**

It prevents temporary browser-state conventions from becoming permanent database access logic and keeps a clean integration point for later PostgreSQL services.

**How are permissions enforced?**

The backend verifies JWT identity and role. Business routes verify owner type and business membership. Staff assignment models exist. UI role routing is not a security control.

**How are refresh tokens protected?**

The refresh JWT is HttpOnly, while only an Argon2 hash is stored in PostgreSQL. Rotating a refresh token revokes the prior row and creates a replacement row.

## Order lifecycle questions

The interview-safe lifecycle is:

`submitted -> accepted -> reserved -> processing -> dispatched -> delivery in transit -> delivered -> completed`

Rejection ends submitted orders. Failed delivery is a delivery-status outcome, not an order-status replacement.

Payment status is independent: submitted prepaid orders remain awaiting payment until a simulated record is made. POD orders remain due until delivery, after which the demo settles them.

## FEFO cross-questions

**What is FEFO?**

First Expiry First Out: batches with the earliest expiry date are reserved and deducted before later batches.

**How does it prevent overselling?**

Before mutation, the demo calculates available quantity as on-hand minus reserved quantity. Reservation is committed only after every ordered line passes availability validation.

**How would PostgreSQL make this safer?**

Use a transaction, primary-key-ordered row locks, one selected production unit, and atomic balance/reservation updates. Reject all lines if any line cannot be fulfilled.

**What is a batch without expiry?**

The PRD specifies dated batches before undated batches; category tracking must define whether expiry data is required.

## Technology questions

**Why NestJS?**

It provides module boundaries, dependency injection, and controllers/services that fit the planned identity, business, catalogue, and order domains.

**Why Prisma?**

It provides typed database access and migration/schema management for PostgreSQL.

**Why TanStack Query?**

It separates server-state fetching, caching, loading, and error states from workspace presentation.

**Why no real payments or logistics?**

The project is explicitly a portfolio MVP. External integrations would require contracts, credentials, compliance, and production accounts that do not exist.

## Technical limitations to mention

- Demo state is browser-local, not shared across users.
- Demo staff authorization is role-aware but not assignment-aware.
- PostgreSQL does not currently contain the core catalogue, stock, order, payment, or delivery models.
- Demo FEFO is sequential, not concurrency-tested against PostgreSQL row locks.
- No real tax, legal verification, payments, route optimization, or logistics integration exists.
