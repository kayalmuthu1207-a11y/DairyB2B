# DairyLink implementation plan

Status: ready for review. No application code, dependencies, or repository setup are included in this step.

This plan turns `docs/PRD.md`, `docs/DATABASE_DESIGN.md`, `docs/PERMISSION_MATRIX.md`, and `docs/API_CONTRACTS.md` into a build order. Each phase depends on the phase before it unless a section says otherwise. A phase is finished only when its testing checkpoint passes.

The technology stack stays as selected: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query, NestJS, REST, PostgreSQL, Prisma, and JWT with role, business, and assignment checks.

## 1. Build rules

- Keep one NestJS API and one React app in an npm-workspace monorepo. Add a shared package only when both apps would otherwise copy a contract.
- Put business rules in services, not in React components and not in Prisma hooks scattered across modules.
- Use a database transaction for checkout, allocation, reservation release, dispatch consumption, and any command that writes an order event together with a payment or stock change.
- Do not calculate GST, do not verify FSSAI or GSTIN, and do not add a payment gateway.
- Do not enforce quantity increments until that rule is written into the PRD.
- Do not block expired batches during allocation until that decision is made.
- Leave suspended in-flight orders unchanged and return the documented conflict. Do not choose continuation or automatic cancellation in code.
- Label simulated payments and invoices in the API and the interface.
- Prefer a clear state transition and an audit row over a generic update endpoint.

Visual design can proceed in parallel with the backend phases. Frontend work for a phase starts after that phase's API checkpoint. Wireframes are still useful, but they are not a dependency for the database or the order transaction.

## 2. Phase 0 — Documentation

Depends on: the approved PRD and the eight approved interpretations.

Work already prepared:

- `docs/PRD.md`
- `docs/DATABASE_DESIGN.md`
- `docs/PERMISSION_MATRIX.md`
- `docs/API_CONTRACTS.md`
- this plan

Checkpoint: the documents are reviewed before any scaffold. Unresolved items in section 6 of this plan stay unresolved in code.

## 3. Phase 1 — Workspace and local runtime

Depends on: Phase 0 approval.

Deliverables:

- `apps/api` and `apps/web` workspaces, TypeScript, lint, and format configuration.
- PostgreSQL in Docker Compose for local development.
- Environment example with database URL, JWT secrets, CORS origin, sandbox email settings, and the initial administrator email and password. No secret values committed.
- API health check and a web shell that can call it.
- Prisma migration tooling inside the API, with the first migration still empty or limited to the health connection.

Checkpoint:

- A clean install and local database start are documented.
- The API refuses to boot when a required environment variable is missing.
- The web shell renders at desktop and mobile widths.

## 4. Phase 2 — Identity, business, and access

Depends on: Phase 1.

Deliverables:

- Users, refresh tokens, businesses, addresses, units, branches, staff assignments, and audit rows.
- Registration, login, refresh, logout, forced password change, and staff creation.
- Administrator review: approve, reject, suspend, and reactivate.
- Seeded administrator from the environment, created only when one does not exist.
- Category table and administrator category endpoints. Seed the approved dairy category names. Tracking flags start editable; the seed may set both true and the administrator can change them. That seed is configuration, not a regulatory default.
- Server guards for role, business, and assignment.

Checkpoint:

- Owner registration cannot create a second business.
- Staff cannot self-register into a business and must change the initial password.
- A disabled user cannot refresh a session.
- Retailer routes cannot create production units, and manufacturer routes cannot create branches.
- Another business's unit or branch id returns `404`.
- Pending and suspended businesses are not returned by discovery. Discovery itself can return an empty approved list until catalogue data exists.

## 5. Phase 3 — Catalogue, pricing, and discovery

Depends on: Phase 2.

Deliverables:

- Products, variants, price tiers, and unit availability.
- Publish rules.
- Retailer discovery by text, category, manufacturer, city, and state.
- Manufacturer draft view.

Checkpoint:

- The qualifying tier is the highest minimum quantity the ordered quantity meets. Cover a quantity that matches an exact tier boundary and a quantity between two tiers.
- A variant cannot be published when its lowest tier starts above its MOQ, or when no active unit offers it.
- An unapproved manufacturer cannot publish.
- Discovery never returns a draft, a suspended manufacturer, or another business's stock quantities.
- City and state filters use the registered address only.

## 6. Phase 4 — Inventory

Depends on: Phase 3, because receipts point at variants and units.

Deliverables:

- Batch and non-batch balances, receipts, adjustments, movement history, and expiry list.
- Manufacturer-configured expiry lead time. No platform default when it is null.
- Available quantity derived from on-hand and reserved.

Checkpoint:

- A non-batch category keeps one balance row per variant and unit.
- A batch category rejects a receipt without a lot, and an expiry category rejects a receipt without a date.
- Adjustments require a reason and cannot drive on-hand below reserved.
- Staff can write stock only for assigned units.
- Two concurrent adjustments cannot make available quantity negative.

## 7. Phase 5 — Cart and order creation

Depends on: Phases 3 and 4. Checkout does not reserve stock, but it must refuse unpublished or unavailable variants.

Deliverables:

- One server cart per user.
- Quote endpoint that shows tier, delivery charge, optional merchandise minimum, null tax, and credit projection.
- Idempotent order creation with snapshots, a payment row, and the submitted status event.

Checkpoint:

- A cart cannot mix manufacturers.
- The delivery charge shown on the quote is the charge stored on the order after the manufacturer changes the setting.
- A missing delivery setting does not become free delivery.
- Repeating the same idempotency key returns one order. A reused key with a different body conflicts.
- Prepaid creation leaves payment at `awaiting_payment` and does not reserve stock.
- Credit checkout rejects an unapproved retailer and a configured limit overrun, and it allows checkout when the limit is null.
- Retailer staff cannot order for an unassigned branch.
- Tests use paise integers and assert `taxPaise` is null.

## 8. Phase 6 — Acceptance and allocation

Depends on: Phases 4 and 5.

Deliverables:

- Accept, reject, and allocate.
- FEFO reservation inside one unit, including several batches for one line.
- Row locks in primary-key order and all-or-nothing reservation.
- Invoice record on acceptance, marked simulated and not a GST invoice.
- Prepaid gate before allocation.

Checkpoint, including a real PostgreSQL concurrency test:

- Insufficient stock rejects the allocation and leaves balances unchanged.
- Two concurrent allocations of the last available quantity let one succeed and one fail.
- The successful reservation uses the earliest expiry first.
- An order cannot be reserved onto two units.
- Accept is allowed before prepaid recording. Allocate is not.
- Acceptance does not change payment status.
- A suspended business cannot accept a new order. Later fulfilment commands return the unresolved-suspension conflict and do not mutate the order.

## 9. Phase 7 — Delivery and order progress

Depends on: Phase 6.

Deliverables:

- Processing, dispatch, delivery events, proof-of-delivery note, and completion.
- Separate delivery statuses and events.
- Dispatch consumes reservations and reduces on-hand quantity.

Checkpoint:

- Manufacturer-managed dispatch requires personnel details. Third-party dispatch requires a partner name. Tracking remains optional.
- Staff cannot choose the mode.
- Completing an order requires delivery status `delivered` and does not settle payment.
- A delivery event does not change order or payment status.
- Assigned staff cannot see an order before a unit is selected.

## 10. Phase 8 — Simulated payments and credit

Depends on: Phases 5 and 7. The prepaid record endpoint can be built as soon as Phase 5 exists; POD settlement waits for delivery.

Deliverables:

- Prepaid record, POD settlement, and credit settlement.
- Credit approval, revocation, terms, optional limit, and derived outstanding balance.
- Payment transaction history.

Checkpoint:

- Each payment command changes only the payment row and its transaction history.
- POD settlement is rejected before the delivery is delivered.
- A recorded prepaid payment is not reversed by a later cancellation.
- Void applies only to an obligation that was never recorded or settled, and only when the order is rejected or cancelled.
- Outstanding credit excludes void, settled, rejected, and cancelled orders.
- Invoice and payment responses include the simulated notice.

## 11. Phase 9 — Cancellation and complaints

Depends on: Phases 6 and 7. Payment void behaviour also needs Phase 8.

Deliverables:

- Retailer cancellation before acceptance.
- Manufacturer approval or refusal after acceptance, with restoration of the prior status.
- Reservation release when cancellation happens before dispatch.
- Complaint records, demo evidence, and resolution notes.

Checkpoint:

- Refusal returns the order to the saved prior status.
- Approval before dispatch releases every active reservation and does not increase on-hand quantity beyond removing the reservation.
- Approval after dispatch does not invent a restock.
- A complaint does not change order, stock, invoice, or payment records.
- Evidence over the demo size or type limit is rejected.

## 12. Phase 10 — Notifications and dashboards

Depends on: the events from Phases 2 through 9.

Deliverables:

- In-app notifications for the event list in the database design.
- Sandbox email attempt that cannot roll back the business transaction.
- Manufacturer, unit, retailer, branch, and administrator dashboards.

Checkpoint:

- A failed email still leaves the order or verification change committed.
- Users can read only their own notifications.
- Dashboard totals match the order and stock queries for the same scope.
- Staff dashboards do not include unassigned units or branches.

## 13. Phase 11 — Portfolio demo and deployment

Depends on: Phases 1 through 10, and the critical checkpoints in Phases 5, 6, and 8.

Deliverables:

- A documented demo script that follows the PRD success criteria: two production units, a tiered variant, two retailer branches, one successful order, one insufficient-stock rejection, and both delivery modes.
- Seed data that uses fictional businesses and clearly simulated payments. No real identity documents.
- Deployment and setup notes, including required environment variables and the administrator bootstrap.
- A Postman collection or the generated OpenAPI document for the reviewed endpoints.

The demo catalogue should use a small set of fictional dairy variants. Exact pack sizes are still an open product choice, so the seed should be easy to replace and should not be treated as the permanent assortment.

Checkpoint:

- The success-criteria path can be run from the documented script.
- Automated tests cover tier selection, checkout snapshots, credit limit, prepaid allocation gate, insufficient stock, and concurrent reservation.
- Responsive checks cover the order path at desktop and mobile widths: discovery, quote, submit, manufacturer accept and allocate, and status history.
- Empty, loading, and error states are present on those screens.

## 14. Suggested application layout

Use this shape when scaffolding is approved. It is intentionally smaller than a microservice layout.

```text
apps/api/src/
  auth/
  businesses/
  catalog/
  inventory/
  orders/
  payments/
  delivery/
  complaints/
  notifications/
  admin/
  common/          guards, errors, transactions, request validation
apps/web/src/
  app/             router and role layouts
  features/        one folder per workflow above
  components/ui/   shadcn/ui
  lib/             API client and formatting
```

Frontend server state belongs in TanStack Query. The session stores the current user and access token only. Forms use React Hook Form and Zod, repeating the API rules for faster feedback without becoming the source of truth.

## 15. Testing approach

- Service tests for tier selection, credit projection, and FEFO ordering.
- API tests against PostgreSQL for authorisation, checkout, allocation, and payment separation. Do not use an in-memory database for the concurrency checkpoint.
- One test that runs two allocations against the same batches.
- Frontend tests for the quote and the manufacturer decision screens after those screens exist.
- Browser verification of the demo path before the portfolio build is called complete.

A phase does not need every future test. It does need the checkpoint listed for that phase, and later phases must not delete those tests.

## 16. Decisions still blocked

Implementation may leave a nullable column or a fail-closed response for these. It may not fill in the missing rule.

| Topic | What the build does meanwhile |
| --- | --- |
| Demo pack sizes and sale units | Free-text fields and a replaceable seed |
| Quantity-increment rule | Store the value, return `quantityIncrementEnforced: false`, do not reject quantities with a guessed modulus |
| Service areas | Text conditions only. No geofence |
| Cancellation fees, returns, short delivery, and compensation | Record the confirmed cancellation and complaint paths only |
| Restock after dispatch | No automatic stock return |
| Verification documents | Text details only. No document upload |
| GST calculation and invoice legal form | Null tax and a simulated, non-GST notice |
| FSSAI obligations | Optional unverified number. No licence workflow |
| Overdue credit | Show the due date. Do not block or add interest |
| Recorded prepaid payment after cancellation | Leave it recorded. No refund endpoint |
| Expired-batch allocation | FEFO may still select an expired batch |
| Suspension of in-flight fulfilment | Conflict response, no state change |
| Custom staff permissions | Fixed role matrix |
| Invitation emails | Direct staff creation only |

## 17. Later expansion that this plan keeps possible

These items are not built now. The schema and module boundaries should not make them unnecessarily expensive later:

- An `invitations` table and accept endpoint without changing the one-business rule.
- A real payment provider behind the existing payment and transaction records.
- Reviewed tax fields on the invoice snapshot.
- Service areas and a different delivery-charge calculator, while old orders keep the snapshotted charge.
- A notification queue in place of the inline email send.
- Separate stock-reservation workers, using the same reservation rows and lock order.
- Indian-language messages, with user-facing copy kept out of business-rule code.

Automated production-unit allocation, route optimisation, demand forecasting, multi-country operation, and a full accounting suite remain outside the product scope, not just outside the first sprint.
