# DairyLink permission matrix

Status: ready for review. Roles and scope follow `docs/PRD.md`. Custom per-staff permission flags are not in the MVP. Every person in a staff role has the same fixed access, limited to the units or branches assigned to them.

The API enforces this matrix on the server. Hiding a button is not authorisation.

## 1. Roles

| Role | Membership | Scope |
| --- | --- | --- |
| `platform_admin` | No business | Platform verification, suspension, category configuration, and reported issues |
| `manufacturer_owner` | One manufacturer | That business, all of its production units, its catalogue, and its orders |
| `manufacturer_staff` | One manufacturer | Only assigned production units |
| `retailer_owner` | One retailer | That business and all of its branches |
| `retailer_staff` | One retailer | Only assigned branches |

A user has one role and at most one business. An owner cannot also be staff of the same business, and a user cannot belong to both a manufacturer and a retailer. Those combinations wait until the one-business rule is deliberately changed.

Owners are created by self-registration. Staff users are created by the owner of their business. Staff cannot self-register into a business. The seeded platform administrator is created from environment configuration, not from the public registration form.

## 2. Scope rules

1. A request that names another business's order, product, unit, branch, invoice, payment, or stock returns `404`. It does not return `403`, so the response does not reveal that the record exists.
2. Manufacturer staff can read an order only after a production unit is assigned and that unit is one of their assignments. Submitted and accepted orders are owner-only because no unit has been selected.
3. Retailer staff can place and read orders only for assigned branches. The branch on the cart must be one of those branches.
4. Discovery returns approved manufacturers that are not suspended, and only their published products and active variants. Drafts are visible to that manufacturer's owner. Administrators can review business records but are not a second catalogue editor.
5. An inactive unit cannot be newly allocated and is not a current availability source. Historical orders that already name it remain readable.
6. A disabled user cannot authenticate. Existing refresh tokens are revoked when the user is disabled.
7. Suspension hides the business from discovery and blocks new publication, new checkout, and acceptance of orders still in `submitted`. Rejecting a `submitted` order remains allowed.
8. Effect of suspension on an order that is already `accepted` or further along is unresolved. Until it is decided, those transitions return `409` with code `business_suspended_inflight_unspecified` and do not change the order. The implementation must not silently continue or silently cancel them.

## 3. Capability matrix

`Own` means the caller's business. `Assigned` means an assigned unit or branch. `—` means no access.

| Capability | Admin | Manufacturer owner | Manufacturer staff | Retailer owner | Retailer staff |
| --- | --- | --- | --- | --- | --- |
| Register and log in | Seeded account | Yes | Yes | Yes | Yes |
| Change own password | Yes | Yes | Yes | Yes | Yes |
| Review, approve, or reject a business | Yes | — | — | — | — |
| Suspend or reactivate a business | Yes | — | — | — | — |
| Disable or enable a user | Yes | Own staff only | — | Own staff only | — |
| Create a business profile | — | Own, once | — | Own, once | — |
| Edit own business profile and addresses | — | Own | — | Own | — |
| Configure delivery charge and conditions | — | Own | — | — | — |
| Configure expiry-alert lead time | — | Own | — | — | — |
| Create and edit production units | — | Own | — | — | — |
| Create and edit branches | — | — | — | Own | — |
| Create staff and set assignments | — | Own units | — | Own branches | — |
| Manage product categories | Yes | — | — | — | — |
| Create and edit products, variants, tiers, and availability | — | Own | — | — | — |
| Publish a product | — | Own, and only when the business is approved | — | — | — |
| Browse approved manufacturers and published products | Read for review | Own catalogue, including drafts | Own catalogue, read | Yes | Yes |
| Record a stock receipt or adjustment | — | Own units | Assigned units | — | — |
| Read stock, movements, and expiry lists | — | Own units | Assigned units | — | — |
| Create and replace a cart | — | — | — | Own branches | Assigned branches |
| Place an order | — | — | — | Own branches | Assigned branches |
| Read orders | Platform activity counts, not order editing | Own | Assigned unit only | Own | Assigned branch only |
| Accept or reject an order | — | Own | — | — | — |
| Allocate a production unit | — | Own | — | — | — |
| Move an order through processing and dispatch | — | Own | Assigned unit | — | — |
| Choose delivery mode and personnel or partner | — | Own | — | — | — |
| Record later delivery events and proof-of-delivery text | — | Own | Assigned unit | Read | Read assigned |
| Complete an order | — | Own | Assigned unit | — | — |
| Record an order exception | — | Own | Assigned unit | — | — |
| Cancel before acceptance | — | — | — | Own branch order | Assigned branch order |
| Request cancellation after acceptance | — | — | — | Own | Assigned branch |
| Approve or refuse cancellation | — | Own | — | — | — |
| Record simulated prepaid payment | — | — | — | Own order | Assigned branch order |
| Record simulated POD or credit settlement | — | Own | — | — | — |
| Approve, change, or revoke retailer credit | — | Own | — | Read own approvals | — |
| Read invoices | Read | Own sales | Assigned unit's orders | Own purchases | Assigned branch |
| Create a complaint and upload demo evidence | — | — | — | Own order | Assigned branch order |
| Update complaint resolution | Yes | Own order | — | Read | Read assigned |
| Read own notifications | Yes | Yes | Yes | Yes | Yes |
| Manufacturer, unit, retailer, and admin dashboards | Admin dashboard | Manufacturer and all units | Assigned units | Retailer and all branches | Assigned branches |

Platform administrators do not change prices, stock, payments, or order status. "Resolve reported issues" is the complaint resolution update plus the verification and suspension actions. It is not a general edit right over tenant data.

## 4. Actions that depend on status

A caller who passes the role check can still be rejected because the record is in the wrong state.

| Action | Who | Record precondition |
| --- | --- | --- |
| Accept | Manufacturer owner | Order is `submitted`. Business is `approved` |
| Reject | Manufacturer owner | Order is `submitted`. Reason present |
| Allocate | Manufacturer owner | Order is `accepted`. Selected unit is active and owned. Every line is available there and fully reservable. Prepaid payment status is `payment_recorded` |
| Start processing | Owner or assigned unit staff | Order is `reserved` |
| Dispatch | Owner or assigned unit staff | Order is `processing`. Owner has already set delivery mode and the required personnel or partner name. This action creates the delivery record |
| Delivery update | Owner or assigned unit staff | Delivery exists. The next delivery status is legal |
| Complete order | Owner or assigned unit staff | Order is `dispatched` and delivery status is `delivered`. Payment status is not changed by this action |
| Record prepaid payment | Retailer owner or assigned branch staff | Method is `prepaid` and status is `awaiting_payment` |
| Settle POD | Manufacturer owner | Method is `pay_on_delivery`, status is `due_on_delivery`, and delivery status is `delivered` |
| Settle credit | Manufacturer owner | Method is `business_credit` and status is `on_credit` |
| Cancel immediately | Retailer owner or assigned branch staff | Order is `submitted` |
| Request cancellation | Retailer owner or assigned branch staff | Order is `accepted`, `reserved`, `processing`, or `dispatched` |
| Decide cancellation | Manufacturer owner | Order is `cancellation_requested`. Reason present |
| Record exception | Owner or assigned unit staff | Order is `reserved`, `processing`, or `dispatched`. Reason present |

Staff never accept, reject, allocate, approve credit, change delivery settings, or choose delivery mode. The owner selects the fulfilling unit. Staff then work on that unit's orders.

## 5. Credit and checkout restrictions

Checkout is allowed only when all of the following are true:

- The caller is an approved retailer's owner, or staff assigned to the selected branch.
- The manufacturer is `approved`.
- The cart contains only that manufacturer's active, published variants.
- Each variant is available at one or more active units.
- Each quantity is an integer greater than or equal to its MOQ.
- A price tier qualifies. The tier used is the one with the highest qualifying minimum quantity.
- The manufacturer has a delivery-settings row. The quote shows that charge before submission.
- If a merchandise minimum is configured, the subtotal meets it.
- The selected payment method is one the manufacturer accepts for that retailer. `business_credit` requires an `approved` credit row. A configured limit must fit the current outstanding balance plus this order total.
- The caller supplies an idempotency key.

Quantity increments are not an additional pass/fail check while their rule is unresolved.

Recording a payment never marks the order delivered, reserved, or completed. Allocating an order never marks a payment settled.

## 6. Audit

The following writes record the acting user: verification and suspension, staff creation and assignment, stock movements, order status events, payment transactions, delivery events, credit changes, and complaint resolution. A user cannot write an audit row for a business they cannot access, and audit history is not editable through the API.
