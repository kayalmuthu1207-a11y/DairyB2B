# DairyLink API contracts

Status: ready for review. These are the MVP REST contracts for `/api/v1`. They follow `docs/PRD.md`, `docs/DATABASE_DESIGN.md`, and `docs/PERMISSION_MATRIX.md`.

Unknown business rules are not given hidden defaults. Where a rule is unresolved, the endpoint fails closed or ignores the unused field, as stated below.

## 1. Conventions

- JSON requests and responses. Times are ISO-8601 UTC. Calendar dates are `YYYY-MM-DD`.
- Identifiers are UUID strings.
- Money fields are integers in paise. `currency` is always `INR`.
- Authenticated requests send `Authorization: Bearer <access-token>`.
- Lists use `page` (default 1) and `pageSize` (default 20, maximum 100).

```json
{
  "data": [],
  "page": 1,
  "pageSize": 20,
  "total": 0
}
```

- Errors use one shape. `details` is an empty array when there is nothing to add.

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Quantity is below the minimum order quantity.",
    "details": [{ "field": "items[0].quantity", "value": 2 }]
  }
}
```

| HTTP status | When |
| --- | --- |
| `400` | Validation failed |
| `401` | Missing, expired, or revoked authentication |
| `403` | Authenticated, but the role cannot perform the action |
| `404` | Missing, or present but outside the caller's business, unit, or branch |
| `409` | Illegal state, stale idempotency key, insufficient stock, credit limit, or duplicate |
| `201` | Resource created |
| `200` | Other success |

Cross-tenant access is `404`, not `403`.

Validation runs on the server for every field. The browser may repeat it, but the API does not trust that.

Passwords are 12 to 72 characters and contain at least one letter and one number. The stored value is an Argon2id hash. Access tokens last 15 minutes. Refresh tokens last 7 days, are rotated, and are stored only as a hash. The refresh token is an HttpOnly cookie. Login failures are rate-limited; the starting security setting is 5 failures per 15 minutes for an email address.

## 2. Authentication and account

### `POST /auth/register`

Creates an owner without a business. Staff and administrators cannot be created here.

Request:

```json
{
  "email": "owner@example.com",
  "password": "a-long-password-1",
  "fullName": "Asha Menon",
  "phone": "9847012345",
  "role": "manufacturer_owner"
}
```

`role` is `manufacturer_owner` or `retailer_owner`. Response `201` returns the public user and an access token, and sets the refresh cookie.

`409` `email_in_use` when the email exists.

### `POST /auth/login`

Request: `email`, `password`. Response matches registration. `401` `invalid_credentials` for a bad password, unknown email, or disabled user. The message does not say which of those occurred.

### `POST /auth/refresh`

Uses the refresh cookie. Rotates the token. `401` when the cookie is missing, expired, revoked, or reused.

### `POST /auth/logout`

Revokes the current refresh token. `204` with an empty body.

### `POST /auth/change-password`

Request: `currentPassword`, `newPassword`. Required when `mustChangePassword` is true before any other business call. Those other calls return `403` `password_change_required`.

### `GET /me`

Returns `id`, `email`, `fullName`, `phone`, `role`, `businessId`, `mustChangePassword`, and `status`.

## 3. Business, locations, and staff

### `POST /businesses`

Owner with no business yet. Request:

```json
{
  "legalName": "Malabar Dairy Pvt Ltd",
  "displayName": "Malabar Dairy",
  "email": "orders@example.com",
  "phone": "9847012345",
  "submittedDetails": "Manufacturer of packaged milk and curd.",
  "gstin": null,
  "fssaiNumber": null,
  "address": {
    "line1": "12 Industrial Estate",
    "line2": null,
    "city": "Kochi",
    "state": "Kerala",
    "postalCode": "682001"
  }
}
```

`gstin` and `fssaiNumber` are optional strings with a maximum of 20 characters. The API does not check them against a government registry. Response `201` includes `status: "pending_review"`. A second business for the same user returns `409` `business_already_exists`.

### `GET /businesses/current`

### `PATCH /businesses/current`

Owner updates profile and registered address. Status, review note, and verification outcome are not editable here.

### `PUT /businesses/current/delivery-settings`

Manufacturer owner. Request:

```json
{
  "chargePaise": 5000,
  "conditionsNote": "Charged once per order inside cities where we already deliver.",
  "minimumOrderPaise": 100000
}
```

`chargePaise` is required and may be `0`. `minimumOrderPaise` may be null. The note may describe a service area, but the API does not geofence it. Response is the saved setting.

### `PATCH /businesses/current/expiry-alert`

Manufacturer owner. Request: `expiryAlertLeadDays` as an integer `>= 0`, or `null` to clear it.

### Production units and branches

| Method and path | Who | Notes |
| --- | --- | --- |
| `GET /production-units` | Manufacturer owner; staff receive assigned units only | |
| `POST /production-units` | Manufacturer owner | Name, contact, and address required |
| `PATCH /production-units/:id` | Manufacturer owner | Name, contact, address, or `active` / `inactive` |
| `GET /branches` | Retailer owner; staff receive assigned branches only | |
| `POST /branches` | Retailer owner | At least one branch is required before checkout |
| `PATCH /branches/:id` | Retailer owner | |

Creating a unit on a retailer, or a branch on a manufacturer, returns `403` `wrong_business_type`.

### Staff

`POST /staff`, owner only.

```json
{
  "fullName": "Unit Supervisor",
  "email": "supervisor@example.com",
  "phone": "9847011111",
  "initialPassword": "temporary-pass-1",
  "assignments": [{ "productionUnitId": "uuid" }]
}
```

Retailer owners send `retailerBranchId` instead. Exactly one assignment id is present in each entry. At least one assignment is required. The new user has `mustChangePassword: true`. Response `201` omits the password.

`PATCH /staff/:id` updates assignments or sets `status` to `active` or `disabled`. Owners cannot create a second owner or change their own role.

`GET /staff` lists the business staff.

## 4. Admin and categories

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /admin/businesses?status=&type=` | — | Verification and business list |
| `GET /admin/businesses/:id` | — | Profile, address, and review history |
| `POST /admin/businesses/:id/approve` | Optional `reviewNote` | Status `approved` |
| `POST /admin/businesses/:id/reject` | `reviewNote` required | Status `rejected` |
| `POST /admin/businesses/:id/suspend` | `reviewNote` required | Status `suspended` |
| `POST /admin/businesses/:id/reactivate` | Optional `reviewNote` | Status `approved` |
| `POST /admin/users/:id/disable` | — | Disables a non-admin user and revokes refresh tokens |
| `POST /admin/users/:id/enable` | — | Sets the user `active` |
| `GET /admin/activity` | — | Counts of businesses by status, orders by status, and open complaints. Not a tenant order editor |
| `GET /admin/categories` | — | Includes tracking flags |
| `POST /admin/categories` | `name`, `slug`, `tracksBatches`, `tracksExpiry` | `tracksExpiry` requires `tracksBatches` |
| `PATCH /admin/categories/:id` | Same flags and name | Existing stock rows must already satisfy the new flags, or the call returns `409` `category_stock_shape_conflict` |

`GET /categories` is available to any authenticated business user and returns the category id, name, slug, and both tracking flags.

## 5. Catalogue

Manufacturer owner for writes. Staff may `GET` their business catalogue.

### `POST /products`

```json
{
  "categoryId": "uuid",
  "name": "Toned milk",
  "description": "Pasteurised toned milk.",
  "storageNotes": "Keep refrigerated.",
  "shelfLifeNotes": "Use by the date on the pack.",
  "status": "draft"
}
```

### `PATCH /products/:id`

Can set `published` only when the business is `approved`, the product has an active variant, that variant has a valid tier, and the variant is available at one or more active units. Otherwise `409` `not_publishable`.

### `POST /products/:id/variants`

```json
{
  "sku": "MILK-1L",
  "displayName": "1 litre pouch",
  "packageDescription": "1 litre pouch",
  "packageSizeText": null,
  "saleUnit": "pouch",
  "moq": 20,
  "quantityIncrement": null
}
```

`quantityIncrement` is stored and returned, but checkout does not enforce it. The response includes `"quantityIncrementEnforced": false` so clients do not present it as an active rule.

### `PUT /variants/:id/price-tiers`

Replaces the tier set.

```json
{
  "tiers": [
    { "minQuantity": 20, "unitPricePaise": 4800 },
    { "minQuantity": 100, "unitPricePaise": 4500 }
  ]
}
```

Tiers must be unique by `minQuantity`. The lowest minimum must be less than or equal to the variant MOQ. Prices are positive paise.

### `PUT /variants/:id/availability`

```json
{
  "units": [
    { "productionUnitId": "uuid", "isAvailable": true }
  ]
}
```

The unit must belong to the manufacturer.

### Discovery

Authenticated approved retailers only. Pending, rejected, suspended, and anonymous callers receive `403` `discovery_not_available`.

| Path | Filters |
| --- | --- |
| `GET /discovery/manufacturers` | `q`, `city`, `state` |
| `GET /discovery/manufacturers/:id` | Published catalogue only |
| `GET /discovery/products` | `q`, `categoryId`, `manufacturerId`, `city`, `state` |

`city` and `state` match the manufacturer's registered address. The response does not include a delivery-coverage flag. Product search matches product name, variant name, and SKU with case-insensitive comparison.

A discovery product includes its active variants, package description, sale unit, MOQ, tiers, and whether any active unit currently marks it available. It does not include other retailers' orders or exact batch quantities. Exact stock is the manufacturer's fulfilment data and is checked at allocation.

## 6. Inventory

| Method and path | Who | Request |
| --- | --- | --- |
| `GET /inventory?productionUnitId=` | Owner for own units; staff for assigned units | Returns batches with `quantityOnHand`, `quantityReserved`, and `quantityAvailable` |
| `GET /inventory/movements?productionUnitId=` | Same | Append-only movement history |
| `GET /inventory/expiries?productionUnitId=` | Same | Dated batches ordered by expiry. If a lead time is configured, each row includes `withinAlertLeadTime` |
| `POST /inventory/receipts` | Owner or assigned staff | See below |
| `POST /inventory/adjustments` | Owner or assigned staff | Signed `onHandDelta` and a required `reason` |

Receipt:

```json
{
  "productionUnitId": "uuid",
  "variantId": "uuid",
  "lotCode": "LOT-2026-001",
  "expiryDate": "2026-11-20",
  "quantity": 500,
  "reason": "Morning production"
}
```

When the category tracks batches, `lotCode` is required. When it tracks expiry, `expiryDate` is required. When it tracks neither, the API rejects lot and expiry and adds the quantity to the single balance row. Quantity is a positive integer. The adjustment reason is required even for a positive correction.

The receipt response does not promise that an expired date will be blocked later. Allocation behaviour for expired stock is unresolved.

## 7. Cart, quote, and checkout

### `GET /cart`

Returns the caller's cart or an empty cart object.

### `PUT /cart`

Replaces the cart.

```json
{
  "manufacturerBusinessId": "uuid",
  "retailerBranchId": "uuid",
  "items": [{ "variantId": "uuid", "quantity": 40 }]
}
```

`retailerBranchId` may be null until quoting. All variants must belong to the named manufacturer. A variant from another manufacturer is `409` `mixed_manufacturer_cart`. Quantities are positive integers.

### `DELETE /cart`

Clears the cart. `204`.

### `POST /cart/quote`

Does not create an order. Request may include `paymentMethod`: `prepaid`, `pay_on_delivery`, or `business_credit`.

Response:

```json
{
  "manufacturerBusinessId": "uuid",
  "retailerBranchId": "uuid",
  "lines": [
    {
      "variantId": "uuid",
      "snapshot": {
        "productName": "Toned milk",
        "variantName": "1 litre pouch",
        "sku": "MILK-1L",
        "packageDescription": "1 litre pouch",
        "saleUnit": "pouch"
      },
      "quantity": 40,
      "tierMinQuantity": 20,
      "unitPricePaise": 4800,
      "lineTotalPaise": 192000
    }
  ],
  "subtotalPaise": 192000,
  "deliveryChargePaise": 5000,
  "deliveryConditionsNote": "Charged once per order inside cities where we already deliver.",
  "minimumOrderPaise": 100000,
  "taxPaise": null,
  "totalPaise": 197000,
  "currency": "INR",
  "paymentMethod": "prepaid",
  "credit": null,
  "simulated": true
}
```

The tier on each line is the highest `minQuantity` less than or equal to the quantity. If no tier qualifies, `409` `no_price_tier`. If no delivery setting exists, `409` `delivery_charge_not_configured`. If the merchandise subtotal is below a configured minimum, `409` `minimum_order_not_met`. `taxPaise` is null. The total is subtotal plus delivery charge.

For `business_credit`, `credit` contains `termsText`, `creditLimitPaise`, `outstandingPaise`, `projectedOutstandingPaise`, and `dueDate`. `dueDate` is null when the approval has no payment-term length. Missing approval is `403` `credit_not_approved`. A projected balance above a configured limit is `409` `credit_limit_exceeded`. A null limit omits the limit check.

### `POST /orders`

Header `Idempotency-Key` is required, from 8 to 80 visible ASCII characters. The body is:

```json
{ "paymentMethod": "prepaid" }
```

The order is built from the current quote. The branch must now be set. Success `201` returns the order, its items, its payment, and its initial status event. The cart is cleared only after the transaction commits. The same key and same user and body return the same order. The same key with a different body returns `409` `idempotency_conflict`.

Created records:

- Order status `submitted`.
- Item snapshots and delivery snapshot from the quote.
- Payment in the initial status for that method, with `simulated: true`.
- One `submitted` status event.

No stock reservation and no invoice are created here.

## 8. Orders and fulfilment

### `GET /orders`

Filters: `status`, `branchId`, `productionUnitId`, `manufacturerBusinessId`. Scope comes from the permission matrix. Retailers do not filter by another retailer's branch.

### `GET /orders/:id`

Returns the order, snapshots, status history, payment summary, delivery summary when present, and invoice summary when present. Staff outside the assigned unit or branch receive `404`.

### Order commands

All commands are `POST`. They return the updated order. Illegal transitions return `409` `invalid_order_state`.

| Path | Body | Effect |
| --- | --- | --- |
| `/orders/:id/accept` | None | `submitted` to `accepted`. Creates the simulated invoice |
| `/orders/:id/reject` | `reason` | `submitted` to `rejected`. Voids an unsettled payment obligation |
| `/orders/:id/allocate` | `productionUnitId` | `accepted` to `reserved`, or `409` `insufficient_stock` |
| `/orders/:id/processing` | None | `reserved` to `processing` |
| `/orders/:id/dispatch` | `mode`, personnel or partner fields, optional `trackingReference` | `processing` to `dispatched`. Creates the delivery at `assigned` and consumes reservations |
| `/orders/:id/complete` | None | `dispatched` to `completed` only when delivery is `delivered` |
| `/orders/:id/exception` | `reason` | Terminal `exception` from `reserved`, `processing`, or `dispatched` |
| `/orders/:id/cancel` | Optional `reason` | `submitted` to `cancelled` |
| `/orders/:id/cancellation-requests` | `reason` | Moves a post-acceptance order to `cancellation_requested` |
| `/orders/:id/cancellation-decisions` | `approved` boolean and `reason` | Approval cancels. Refusal restores `statusBeforeCancellation` |

`reason` is required where the table or the PRD requires one. It is trimmed text from 3 to 500 characters.

Allocate request:

```json
{ "productionUnitId": "uuid" }
```

The unit must belong to the manufacturer and be active. Every ordered variant must be available there. The transaction reserves the full quantity for every line or reserves nothing. Batches are chosen earliest expiry first, with undated batches after dated ones. The response includes the reservation rows. It does not split the order onto another unit.

If the category does not track batches, the single balance row for that variant and unit is reserved instead. Expired dated batches are still eligible. The response does not claim they were blocked.

Prepaid allocate returns `409` `prepayment_required` while payment status is `awaiting_payment`. Acceptance remains allowed before that payment.

Dispatch body:

```json
{
  "mode": "third_party",
  "partnerName": "Example Logistics",
  "trackingReference": "TRK-1001"
}
```

`manufacturer_managed` requires `personnelName` and `personnelPhone` instead of `partnerName`. This body is owner-only. Assigned staff may call dispatch only after those details are already stored; their body is empty. If details are missing, staff receive `409` `delivery_details_required`.

A suspended business receives `403` `business_suspended` when accepting a `submitted` order. Reject remains available so the manufacturer can decline an order it can no longer fulfil. Allocate, processing, dispatch, complete, exception, and cancellation decisions return `409` `business_suspended_inflight_unspecified` and do not change the order.

## 9. Payments, credit, and invoices

### `GET /orders/:id/payment`

Returns method, status, amount, due date, `simulated: true`, and the transaction history.

### `POST /orders/:id/payment/record`

Retailer owner or assigned branch staff. Prepaid only. No amount is submitted; the recorded amount is the order total. Status becomes `payment_recorded`. The transaction type is `record`. This does not change order status.

### `POST /orders/:id/payment/settle`

Manufacturer owner. For pay on delivery, delivery must already be `delivered`. For business credit, the status must be `on_credit`. Status becomes `settled` or `credit_settled`. The transaction type is `settle`. Optional `note`. This does not change order or delivery status.

There is no refund endpoint.

### Credit

| Method and path | Who | Notes |
| --- | --- | --- |
| `GET /credit-approvals` | Manufacturer owner; retailer owner sees approvals granted to that retailer | |
| `POST /credit-approvals` | Manufacturer owner | Body below |
| `PATCH /credit-approvals/:id` | Manufacturer owner | Terms, limit, payment-term days, or `revoked` |
| `GET /credit-approvals/:id/balance` | Manufacturer owner or the approved retailer owner | Derived outstanding balance and open credit orders |

Create body:

```json
{
  "retailerBusinessId": "uuid",
  "termsText": "Simulated 14-day credit. This is not a lending agreement.",
  "creditLimitPaise": 5000000,
  "paymentTermDays": 14
}
```

`creditLimitPaise` and `paymentTermDays` may be null. A limit of `0` allows the approval but rejects every new credit order. Revocation does not rewrite existing orders. It blocks new credit checkout.

### `GET /orders/:id/invoice`

Available once the order has been accepted. The payload repeats the order snapshots, sets `taxPaise` to null, and includes:

```json
{
  "simulated": true,
  "notice": "Simulated record. Not a GST invoice and not proof of FSSAI compliance."
}
```

Cancelled orders keep the invoice with `status: "cancelled"`.

## 10. Delivery, complaints, notifications, and dashboards

### `GET /orders/:id/delivery`

Returns `null` until dispatch. Otherwise returns mode, status, personnel or partner fields, tracking reference, proof note, and events.

### `POST /orders/:id/delivery/events`

Owner or assigned unit staff.

```json
{
  "status": "in_transit",
  "note": "Left the production unit.",
  "proofOfDeliveryNote": null
}
```

`proofOfDeliveryNote` is required when `status` is `delivered`, and it is stored as placeholder text. The call does not complete the order and does not settle payment. `exception` requires `note`.

Retailers can read the delivery. They cannot post events.

### Complaints

`POST /orders/:id/complaints` by the retailer owner or assigned branch staff.

```json
{
  "type": "damaged",
  "description": "Four pouches arrived leaking."
}
```

`type` is `damaged`, `missing`, or `expired`. The order must belong to the caller's branch and must be `dispatched`, `completed`, or `exception`. Multipart evidence can be added to `POST /complaints/:id/evidence`. Allowed demo types are PDF, JPEG, PNG, and WebP, up to 5 MB each. Files are stored as demo evidence, not as verified legal exhibits.

`PATCH /complaints/:id` is available to the manufacturer owner of that order and to a platform administrator. Body: `status` of `open`, `in_review`, or `resolved`, plus `resolutionNote` when resolved. No stock, refund, or replacement order is created.

`GET /complaints` is scoped like orders.

### Notifications

`GET /notifications` returns the caller's in-app notifications. `POST /notifications/:id/read` sets `readAt`. Users cannot read another user's notifications.

Email is attempted through the configured sandbox provider. The business response does not fail when email fails. `emailStatus` is visible on the notification row to the recipient.

### Dashboards

| Path | Audience | Contents |
| --- | --- | --- |
| `GET /dashboards/manufacturer` | Manufacturer owner | Order counts by status, merchandise subtotal of completed orders, published product count, and stock totals by unit |
| `GET /dashboards/units/:unitId` | Owner or assigned staff | That unit's available stock, nearest expiries, and orders in `reserved`, `processing`, and `dispatched` |
| `GET /dashboards/retailer?branchId=` | Retailer owner, or staff when `branchId` is assigned | Recent orders and purchased subtotals. Owner may omit `branchId` for the whole business |
| `GET /dashboards/admin` | Platform admin | Businesses by status, verification queue size, order counts, and open complaints |

Sales totals use completed orders and exclude cancelled and rejected orders. They are merchandise subtotals plus snapshotted delivery charges, with tax omitted. They are labelled simulated wherever payment figures are included.

## 11. Fields and behaviours intentionally left out

- No quantity-increment rejection until the divisibility rule is chosen.
- No GST rate, HSN, place-of-supply, or tax split.
- No FSSAI licence check.
- No distance-based delivery charge and no service-area polygon.
- No automated refund, credit note, or replacement order.
- No overdue-credit block, interest, or collection workflow.
- No invitation-email endpoints. Staff creation is the supported path.
- No anonymous catalogue.
- No order line that combines two manufacturers or two fulfilling units.
- No endpoint that marks a payment status by changing an order status, or the reverse.
