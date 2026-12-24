# DairyLink interview preparation

## Thirty-second introduction

DairyLink is a B2B dairy procurement marketplace connecting manufacturers and retailers. A React and TypeScript frontend calls a NestJS REST API. Prisma persists business, catalog, inventory, order and payment records in PostgreSQL. Owners manage their businesses, staff work within assigned locations, and administrators review businesses. Payments and logistics are simulated for the MVP.

## Architecture and stack

- `apps/web` contains the React role workspaces, routing, API client and optional development-only browser demo.
- `apps/api` contains NestJS modules organized by domain, with controllers, DTO validation and services.
- `apps/api/prisma` contains the PostgreSQL schema, migration history and seed script.
- Vite proxies `/api` to the local NestJS server. The API uses Prisma Client for queries and transactions.

## Database design

Users belong to businesses and staff can be assigned to production units or retailer branches. Products have variants and quantity-based price tiers. Inventory batches belong to variants and production units. Orders reference both businesses and a receiving branch, with immutable item and price snapshots. Reservations and stock movements track inventory changes. Payments, payment transactions, invoices, deliveries and status events reference orders. Credit approvals connect manufacturer and retailer businesses.

## Authentication and authorization

Passwords and stored refresh tokens are hashed with Argon2. Login returns a short-lived JWT access token and sets an HttpOnly refresh cookie. Refresh rotation and reuse detection protect sessions. The backend guard verifies identity and roles, and services enforce business and location scope. Password reset and email verification use expiring hashed action tokens. Email delivery requires a configured mailer.

## Marketplace workflow

1. A business registers and an administrator reviews its details and compliance records.
2. An approved manufacturer publishes variants, price tiers, availability and inventory batches.
3. A retailer discovers products, selects a receiving branch and requests a server-calculated quote.
4. Checkout creates an order with an idempotency key. Payment can be prepaid, pay on delivery or approved business credit.
5. The manufacturer accepts the order, allocates stock using first-expiring-first-out, processes and dispatches it. Delivery and completion are tracked separately.
6. Cancellation requests can be approved or refused. Active reservations are released on cancellation. Recorded payments are marked refunded in the simulated ledger. Physical returns after dispatch require separate handling.

## Bugs and design decisions

- Disabled the default browser demo adapter so development uses the live API unless explicitly enabled.
- Bounded cart quantities and checked totals against PostgreSQL integer storage limits.
- Fixed idempotency reuse when a different cart is present and the same key is reused.
- Serialized payment changes with order locks and recorded simulated refunds when paid orders are cancelled or excepted.
- Disabled incremental API build output to avoid stale compiler artifacts.
- Updated development tooling after dependency audit findings. The current lockfile audit reports zero vulnerabilities.

## Demonstration

Follow the README setup, migrate and seed. Sign in as `retailer.owner@dairylink.local` and `milko.owner@dairylink.local` with `DairyPass123!` in separate browser sessions. Show discovery, cart, quote, checkout and manufacturer acceptance. Explain that payment and delivery records are simulated and compliance records do not constitute government verification.

## Verification and limits

The stabilization pass ran API and web lint, production builds, 31 API unit tests, 2 web tests and 10 PostgreSQL integration tests. Prisma validation, client generation and all four migrations passed on PostgreSQL 16. A seeded HTTP smoke test covered login, discovery, cart, quote, checkout, acceptance and cancellation. Browser interaction, live SMTP, external logistics, real payments and physical returns were not verified.
