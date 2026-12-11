# DairyLink implementation status

This report describes code that exists now. It intentionally separates PostgreSQL/NestJS implementation from the development demo repository.

## Implemented and browser-tested

- Development demo sign-in for manufacturer owner, manufacturer staff, retailer owner, retailer staff, and platform administrator.
- Persistent browser demo state through `localStorage`.
- Manufacturer product creation, draft catalogue listing, and inventory-gated publishing.
- Batch stock receipts with lot and expiry date.
- Retailer manufacturer discovery and published-product catalogue.
- Cart add/update and one-manufacturer cart behavior.
- Receiving branch selection and delivery-charge calculation.
- Checkout snapshots for product name, SKU, quantity, tier price, delivery charge, and totals.
- Submitted, accepted, reserved (FEFO), processing, dispatched, in-transit, failed, delivered, and completed demo order states.
- FEFO stock reservation across batches and stock deduction on dispatch.
- Independent order, payment, and delivery status fields.
- Simulated pay-on-delivery and prepaid payment state.
- Delivery configuration, delivery assignment, tracking reference, status updates, and history.
- Administrator business listing, category listing, and status actions in demo mode.
- Landing page, branding, login, registration, manufacturer, retailer, and admin routes.

## Implemented but not browser-tested

- Staff password-change form.
- Existing PostgreSQL business profile and location create/update flows.
- Existing PostgreSQL staff account creation and assignment flows.
- Existing PostgreSQL admin category create/update and business review endpoints.
- PostgreSQL refresh-token rotation and logout.

## Partially implemented

- The PostgreSQL/NestJS API implements authentication, business profiles, locations, staff assignments, admin review, and categories.
- The Prisma schema has identity and business models but not product, variant, tier, stock, cart, order, payment, or delivery models.
- Real PostgreSQL API modules for catalogue and orders are not implemented.
- Retailer and manufacturer staff assignment data exists for PostgreSQL, but demo staff authorization is limited to role routing and is not assignment-aware.
- Complaint, notification, credit, invoice, and production dashboard APIs are not implemented.
- The `POST /auth/register` flow exists on the backend but business setup remains a separate step.

## Not implemented

- Production-grade PostgreSQL catalogue, inventory, cart, order, payment, and delivery modules.
- Real payment gateway.
- Real logistics integration.
- Automated cancellation/restock/complaint workflows.
- Email notification delivery.
- Production staff assignment enforcement in new demo workflow modules.
- Database-backed transactions and PostgreSQL concurrency tests.
- Real identity or regulatory verification.

## Demo credentials

Development only:

| Role | Email | Password |
|---|---|---|
| Manufacturer owner | `manufacturer.owner@dairylink.demo` | `DemoPass123!` |
| Manufacturer staff | `manufacturer.staff@dairylink.demo` | `DemoPass123!` |
| Retailer owner | `retailer.owner@dairylink.demo` | `DemoPass123!` |
| Retailer staff | `retailer.staff@dairylink.demo` | `DemoPass123!` |
| Platform administrator | `admin@dairylink.demo` | `DemoPass123!` |

Credentials are displayed only in development login UI and must not be used or exposed in production.
