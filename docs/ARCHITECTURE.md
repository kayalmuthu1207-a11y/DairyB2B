# DairyLink architecture

## Runtime structure

```text
Browser
  |
  +-- React + TypeScript + Vite
  |     +-- Landing and registration routes
  |     +-- Role workspaces
  |     +-- TanStack Query
  |     +-- Demo repository or REST API adapter
  |
  +-- /api REST calls
        |
        +-- NestJS
              +-- Auth
              +-- Business and locations
              +-- Staff
              +-- Admin
              +-- PostgreSQL/Prisma
```

## Development demo repository

In `import.meta.env.DEV` and unless `VITE_DEMO_MODE=false`, frontend authentication and operational demo endpoints use `apps/web/src/lib/demo-store.ts`.

The demo adapter persists state in `localStorage` under `dairylink-demo-v1` and stores the active demo session under `dairylink-demo-session`. It is an application repository adapter, not a fake success response: invalid quantities, missing branches, unknown products, insufficient stock, and illegal state transitions throw errors.

In production builds, `import.meta.env.DEV` is false, so demo credentials and the demo sign-in adapter are not enabled.

## API flow

```text
React screen
  -> signIn/requestApi
  -> demo repository adapter in development
  -> realistic demo state mutations

React screen
  -> signIn/requestApi
  -> /api REST endpoint
  -> NestJS controller
  -> service
  -> Prisma
  -> PostgreSQL
```

`/api/auth/*` and `/api/admin/*` are real NestJS routes when connected to PostgreSQL. The demo adapter mirrors workflow operations in the browser where PostgreSQL models and modules do not exist.

## Authentication and authorization

- Backend passwords use Argon2id.
- Access tokens expire after 15 minutes.
- Refresh tokens are 7-day JWT tokens stored only as a hash in the database.
- Refresh tokens are rotated.
- Disabled users cannot establish a session.
- Backend role and business checks exist in authentication, business, and admin services.
- Staff assignment fields exist in Prisma.
- Frontend workspace routing is role-aware, but backend route enforcement remains the authoritative security boundary.

## PostgreSQL ER summary

```mermaid
erDiagram
  USER ||--o| BUSINESS : belongs_to
  USER ||--o{ REFRESH_TOKEN : has
  USER ||--o{ STAFF_ASSIGNMENT : has
  BUSINESS ||--o| MANUFACTURER_DELIVERY_SETTING : configures
  BUSINESS ||--o{ PRODUCTION_UNIT : owns
  BUSINESS ||--o{ RETAILER_BRANCH : owns
  BUSINESS }o--o{ PRODUCT_CATEGORY : associates
  PRODUCTION_UNIT ||--o{ STAFF_ASSIGNMENT : assigns
  RETAILER_BRANCH ||--o{ STAFF_ASSIGNMENT : assigns
  USER ||--o{ BUSINESS : creates
  USER ||--o{ BUSINESS : reviews
```

The demo product, batch, cart, order, payment, and delivery entities are currently TypeScript objects and are persisted in browser storage. They are not Prisma models.

## Order lifecycle

```text
submitted
  -> accepted
  -> reserved (one production unit, FEFO)
  -> processing
  -> dispatched
  -> in-transit delivery status
  -> delivered
  -> completed

submitted -> rejected
in-transit -> failed delivery status
```

Order status, payment status, and delivery status are separate fields. Delivered POD behavior changes the payment status to settled in the demo, while completing an order does not automatically settle a payment in the general PostgreSQL design.

## FEFO implementation

For each ordered line in demo mode:

1. Validate every batch unit has enough available quantity.
2. Sort the selected product batches by expiry date ascending.
3. Reserve the required quantity from each batch until the line is fulfilled.
4. Record active reserved quantity separately from on-hand quantity.
5. Dispatch deducts reserved quantity and on-hand quantity.

Batches with earlier expiry dates are used first. Insufficient stock rejects the reservation before any batch is modified.

## Technology choices

- React 18 and TypeScript.
- Vite.
- TanStack Query.
- Tailwind/PostCSS-compatible CSS.
- NestJS 12.
- Prisma 5.
- PostgreSQL 16 through Docker Compose.
- Argon2id password and refresh-token hashing.
- JWT access and refresh tokens.
- Manual demo payments and delivery transitions.

## Technical limitations

- Demo state is browser-local and not secure multi-user data.
- Demo staff roles do not implement unit/branch assignment enforcement.
- No PostgreSQL transactions exist for demo operations.
- No real currency gateway, GST calculations, tax invoice, FSSAI/GST validation, route optimization, or logistics provider.
- No concurrency test is present for the demo FEFO implementation.
