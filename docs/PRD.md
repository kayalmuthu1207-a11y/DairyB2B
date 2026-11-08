# DairyLink Product Requirements Document

## 1. Product overview

DairyLink is an India-focused B2B web platform that connects dairy manufacturers and production units directly with retailers. It supports product discovery, wholesale pricing, ordering, inventory-aware fulfilment, payment records, and delivery coordination.

- **Product type:** B2B procurement marketplace
- **Initial market:** India
- **Release target:** Portfolio MVP
- **Owner:** Solo developer

DairyLink is initially a portfolio simulation, not a live marketplace. Verification, payments, tax, food-safety, and logistics workflows are prototypes until validated with qualified professionals and relevant providers. The demo must not store real identity documents or process real payments.

## 2. Problem statement

Retail shops may rely on multiple intermediaries to source dairy products. This can make supplier discovery, wholesale price comparison, order communication, and fulfilment visibility fragmented.

DairyLink aims to provide a digital channel where verified manufacturers can publish products and wholesale terms, while retailers can procure directly from them.

## 3. Product goals and non-goals

### Goals

- Enable direct manufacturer-to-retailer procurement.
- Give manufacturers control over product catalogue, wholesale pricing, and fulfilment.
- Support multiple production units under one manufacturer.
- Track inventory independently by production unit.
- Support retailer businesses with multiple shop branches.
- Make order status and delivery responsibility visible to both parties.
- Provide a maintainable, secure, and testable full-stack implementation.

### Non-goals for MVP

- Operating a real dairy business or holding real customer funds.
- Building a full accounting/ERP suite.
- Automated production-unit allocation or route optimisation.
- Predictive demand forecasting.
- Deep integrations with every logistics provider.
- Multi-country operations.
- Automated refunds for returns or complaints.
- Real payment gateway processing or legally reviewed credit/collection workflows.

## 4. Target users and roles

### Platform administrator

- Review and manage business registrations and submitted verification details.
- Suspend or reactivate accounts where appropriate.
- Monitor platform-level activity and resolve reported issues.

### Manufacturer business owner / administrator

- Manage the manufacturer business profile and production units.
- Create and manage staff accounts, and assign each staff member to specific production units. Email invitations are a later extension; the data model should not block them.
- Maintain the product catalogue and wholesale price tiers.
- View orders addressed to the manufacturer.
- Select the production unit that will fulfil an order.
- Choose manufacturer-managed or third-party delivery.
- Configure delivery charges and applicable conditions.
- Approve retailers for eligible business-credit orders.

### Manufacturer unit staff

- Access only the production unit(s) they are assigned to.
- View relevant orders and unit inventory.
- Record permitted stock and fulfilment operations.

### Retailer business owner / administrator

- Manage the retailer business profile and branches.
- Create and manage staff accounts, and assign each staff member to specific branches. Email invitations are a later extension.
- Browse verified manufacturers and their available products.
- Place orders for a selected branch.
- View business-wide and branch-level order history.
- Report damaged, missing, or expired goods and track resolution.

### Retailer branch staff

- Access the branch(es) they are assigned to.
- Place and receive orders subject to permissions.
- View relevant branch order information.

## 5. Core features

### Identity and access

- Registration, login, and logout.
- Secure password storage and session/token handling.
- Role- and business-scoped authorisation, including staff-to-unit and staff-to-branch assignments.
- For the initial version, a business owner creates staff accounts directly and assigns manufacturer staff to production units or retailer staff to branches. One user belongs to one business. Platform administrators are not members of a manufacturer or retailer business. An email invitation flow can be added later without changing the membership rule.
- Business verification status, with marketplace access enabled only after platform-admin review.

### Businesses, units, and branches

- Manufacturer and retailer business profiles, addresses, and contact information.
- Multiple production units per manufacturer.
- Multiple shop branches per retailer business.
- Staff membership and assignment to the permitted business, unit, or branch.

### Catalogue, discovery, and pricing

- Dairy and dairy-based product categories, listings, and sellable variants.
- Packaging, sale units, MOQ, and quantity-based wholesale price tiers.
- Availability by production unit.
- Search and filter by product, manufacturer, dairy category, and the manufacturer’s registered city and state. Location search is discovery only. It is not a delivery-coverage check.
- Checkout validation and immutable order-item price and variant snapshots.

### Inventory

- Stock by product variant, production unit, and batch, including lot/batch reference and expiry date where applicable.
- Stock movements and adjustments with reason, timestamp, and audit history.
- Reservation and release that prevent negative available stock.
- Configurable category-specific batch and expiry applicability.
- Reservation uses FEFO: within the selected production unit, stock is reserved from batches with the earliest expiry dates first. Approaching-expiry alerts are shown to manufacturers. No default alert lead time is assumed; a manufacturer may configure one.

### Orders, delivery, payments, and complaints

- Cart scoped to one manufacturer at a time.
- Orders linked to one retailer branch and one manufacturer, with items, quantities, price snapshots, taxes/charges, and totals.
- Accept/reject, exactly one manufacturer-selected production unit per order, and order status history.
- Cancellation and exception handling under the confirmed rules.
- Simulated hybrid payments and invoice records. Payment status stays distinct from order and delivery status.
- Manufacturer-managed or third-party delivery, with a delivery record, status timeline, and proof-of-delivery placeholder.
- Complaint records for damaged, missing, or expired goods, including demo evidence and resolution tracking. Refunds are not automated.

### Dashboards, notifications, and language

- Manufacturer overview: orders, sales totals, products, and stock.
- Unit-level inventory and fulfilment view.
- Retailer overview: recent orders and purchasing history, plus branch-level order history.
- Admin overview: businesses, verification queue, and platform activity.
- In-app and email notifications for key account, order, fulfilment, delivery, and complaint events. Email may use a sandbox/demo provider during development.
- English is the initial interface language. Text and formatting should stay ready for later Indian-language localisation; translation is not part of the MVP.

## 6. Product catalogue and wholesale pricing

The MVP catalogue is limited to dairy and dairy-based products. It includes milk, curd/yogurt, paneer, cheese, butter, ghee, cream, buttermilk, lassi, ice cream, and dairy beverages. General groceries and unrelated FMCG categories are out of scope.

A catalogue product can have multiple sellable variants. For example, milk may be sold as a 500 ml pouch, 1 litre pouch, or 5 litre can. Each variant can have its own SKU/code, package size, sale unit, price tiers, MOQ, and unit-level inventory. Orders reference the selected variant and preserve its name, package description, unit price, and applicable pricing details as a snapshot at purchase time.

Manufacturers specify product name, category, description, packaging/sale unit, applicable shelf-life or storage information, listing status, MOQ, and quantity-based wholesale price tiers. Packaging, sale units, storage conditions, and shelf-life may vary by category and will be modelled as those rules are finalised.

Manufacturers configure variant availability by production unit. Retailers can browse products from all verified manufacturers; unverified or suspended manufacturers are not publicly discoverable. Search and filtering cover product, manufacturer, dairy category, and the manufacturer’s registered city and state. That location filter does not mean the manufacturer delivers there.

The wholesale tier applied at checkout is the tier with the highest minimum quantity that the ordered quantity still meets. The system also validates MOQ and, once an increment rule exists, quantity increments. Specific increment values and the divisibility rule are still unresolved. Checkout confirms that the variant is published and available from at least one production unit. It does not reserve stock, because the fulfilling unit is selected later. The order retains the variant name, package description, unit price, selected tier, and delivery charge used at checkout when catalogue data later changes.

## 7. Inventory and batch management

Inventory is tracked by product variant, production unit, and batch. Stock movements have reasons and timestamps; available stock accounts for reservations. Unit-level stock balances may be derived from or maintained through stock movements. Manufacturers can make stock adjustments with a reason and audit history.

Batch information includes lot/batch reference and expiry date where the category requires them. Category-specific batch and expiry applicability is configurable. Manufacturers can see approaching expiries. If a manufacturer sets an alert lead time, notifications use that lead time. The product does not assume a platform-wide lead time.

The manufacturer chooses the production unit for an accepted order. One order is fulfilled entirely by one production unit and cannot be split across units. Within that unit, reservation may draw from more than one batch. Batches are taken in FEFO order: earliest expiry first. Batches without an expiry date are used only after dated batches. Before confirming allocation, the system validates that the selected unit can cover every line and reserves the required stock atomically. If it cannot, nothing is reserved. Available stock is on-hand quantity minus active reservations and must not go negative, including under concurrent requests. A reserved quantity is released if the order is cancelled before dispatch. Restocking after dispatch is not assumed, because returns rules are still unresolved.

## 8. Order management and fulfilment

Each order belongs to exactly one manufacturer and one retailer branch. A retailer can create separate orders for different manufacturers; a single order cannot combine manufacturers. A cart is scoped to one manufacturer at a time.

Order records include items and quantities, immutable product/variant and price snapshots, taxes/charges and totals, and order status history. Payment method, payment status, and delivery status are stored separately and must not be encoded as order statuses.

Approved order statuses are: `submitted`, `rejected`, `accepted`, `reserved`, `processing`, `dispatched`, `completed`, `cancellation_requested`, `cancelled`, and `exception`.

The manufacturer accepts or rejects a submitted order. Rejection requires a reason. For an accepted order, the manufacturer selects one production unit; the system validates and reserves stock, and the order becomes `reserved`. The manufacturer or assigned unit staff then process and dispatch it. Delivery updates continue until proof of delivery or an exception is recorded. The order is completed only after delivery is recorded as delivered, or it is moved to `exception` or a cancellation state. Completing an order does not by itself change payment status.

A retailer may cancel a `submitted` order before acceptance. After acceptance, the retailer can request cancellation and the manufacturer must approve or refuse it, with a reason either way. Refusal returns the order to the status it had before the request. Approval cancels the order. Fees, cut-off points after dispatch, and compensation rules are not specified. An `exception` is terminal for the MVP; a recovery path from exception is not specified.

### Delivery

- **Manufacturer-managed:** The manufacturer assigns its own delivery personnel.
- **Third-party:** The manufacturer records or selects an external logistics partner and relevant tracking details.
- A delivery record is linked to the order. Delivery status history is retained, with a proof-of-delivery placeholder in the MVP.
- Manufacturers configure the delivery charge and applicable conditions, which may include an optional minimum order amount and a written note. The MVP does not calculate distance-based charges or enforce service areas.
- The configured charge, including a deliberate zero for free delivery, is shown before submission, added to the retailer-facing order total, and preserved on the order. If the manufacturer has not configured a charge, checkout is blocked rather than treating the charge as free.

### Cancellation, returns, and complaints

Retailers may request/cancel before manufacturer acceptance under the configured rules. After acceptance, cancellation requires manufacturer approval and a recorded reason. Retailers can report damaged, missing, or expired goods, attach evidence in the demo workflow, and track resolution. The MVP records complaints but does not automate refunds.

## 9. Manufacturer and retailer workflows

### Manufacturer onboarding

1. User creates an account.
2. User registers a manufacturer business.
3. User submits required business and verification information.
4. A platform administrator manually reviews the submission.
5. Once approved, the business can publish products and operate on the platform.

### Retailer onboarding

1. User creates an account.
2. User registers a retailer business.
3. User adds one or more shop branches and delivery addresses.
4. A platform administrator manually reviews the business registration according to the platform's configured process.
5. Approved retailer users can browse and place orders.

### Product publishing

1. Manufacturer creates a product listing and its sellable variants.
2. Manufacturer specifies product/category information, packaging and sale unit, applicable shelf-life or storage information, and listing status.
3. Manufacturer defines MOQ and quantity-based price tiers for variants.
4. Manufacturer configures variant availability by production unit.
5. The product becomes visible to eligible retailers when published and the manufacturer is verified.

### Retailer ordering

1. Retailer selects a manufacturer and the shop branch receiving the order.
2. Retailer adds one or more products/variants from that manufacturer.
3. System validates MOQ, product availability, the highest qualifying price tier, and the manufacturer’s configured delivery charge. Quantity increments are validated only after that rule is defined.
4. Retailer reviews the order and submits it.
5. System creates an order associated with exactly one manufacturer and one retailer branch, with applicable snapshots.
6. Manufacturer receives the order.

### Manufacturer fulfilment

1. Manufacturer reviews the incoming order.
2. Manufacturer accepts or rejects it, with a reason where required.
3. For an accepted order, manufacturer selects one production unit.
4. System validates the selected unit and reserves required stock atomically in FEFO order. For prepaid orders, this fulfilment step waits until a simulated payment has been recorded. Acceptance itself may happen before that payment.
5. Manufacturer processes and dispatches the order.
6. Delivery updates are recorded until proof of delivery or an exception is recorded.
7. Order is completed or moved to an appropriate exception/cancellation state.

### Payments and invoices

The MVP supports a configurable hybrid payment model. The manufacturer-retailer agreement and order terms determine which method is available for a given order:

- **Prepaid:** Retailer records payment before fulfilment proceeds.
- **Pay on delivery (POD):** Payment is recorded as due on delivery and settled when delivery is completed.
- **Business credit:** Only retailers explicitly approved by the manufacturer can place eligible orders on credit. The manufacturer records credit terms and may set a credit limit. When a limit is set, a new credit order that would make the outstanding balance exceed it is rejected. When no limit is set, the platform does not invent one. Due dates are stored when the manufacturer has defined a payment-term length; otherwise the due date is empty and shown as not set. Outstanding balances and payment history stay visible. What happens after a due date, including overdue blocks, interest, and collections, is not specified.

These are simulated payment flows and records only. No real money is collected, transferred, or settled. Demo transactions are clearly labelled simulated. The system stores the order's selected payment method, payment status, amount, relevant due date where applicable, and transaction/audit history. Payment status remains distinct from order and delivery status.

The MVP provides payment transaction records with clear simulated status and invoice document/record generation for the portfolio workflow. Tax fields are designed for later validation; the product must not claim legal GST compliance without review.

## 10. Business rules

1. Each order belongs to exactly one manufacturer.
2. A retailer may create separate orders for different manufacturers; a single order cannot combine manufacturers.
3. A manufacturer may manage multiple production units.
4. Inventory is tracked at production-unit level and, for the MVP, by product variant and batch.
5. The manufacturer chooses the production unit to fulfil an order.
6. The system validates available stock before confirming unit allocation and reserves the required stock atomically.
7. Manufacturers can configure quantity-based wholesale price tiers.
8. Orders preserve the unit price and applicable pricing details used at checkout, even if catalogue prices change later.
9. One retailer business may manage multiple shop branches.
10. A manufacturer may fulfil deliveries using its own personnel or a third-party logistics provider.
11. One order is fulfilled entirely by one production unit; split fulfilment across units is out of scope for the MVP.
12. Only verified manufacturers are publicly discoverable; suspended manufacturers are not publicly discoverable.
13. Business registration access to the marketplace is enabled after manual platform-admin review.
14. Business credit is available only to retailers explicitly approved by the manufacturer for eligible orders.
15. Payment status is separate from order and delivery status.
16. Retailer cancellation before manufacturer acceptance follows configured rules; after acceptance, cancellation requires manufacturer approval and a recorded reason.
17. The order snapshot includes the final delivery charge shown before submission, and that charge is part of the retailer-facing order total.
18. The applicable wholesale tier is the one with the highest minimum quantity that the ordered quantity meets.
19. Within the selected production unit, stock is reserved from the earliest-expiring batches first. An order is not split across production units. It may use more than one batch in the selected unit.
20. For the MVP, one user belongs to one business. Platform administrators have no manufacturer or retailer membership.
21. Business owners create staff accounts and assign them to units or branches. Invitation emails are future work.
22. Manufacturer discovery location is the registered city and state, not a delivery area.
23. A configured credit limit is enforced. An absent limit is not replaced with a default.
24. Prepaid fulfilment, starting at stock allocation, waits until simulated payment is recorded. Payment status still changes only through the payment record.
25. Order status, payment status, and delivery status change independently.

## 11. Indian GST and FSSAI considerations

DairyLink is India-focused, but its tax and food-safety workflows are portfolio prototypes. Tax fields and invoice records are included so they can be validated later. The MVP must not claim legal GST compliance, and it must not claim FSSAI compliance.

Exact GST invoice fields, tax calculations, HSN treatment, and food-safety or labelling obligations — including any FSSAI licence or registration requirements — are not specified. They must be validated against current Indian requirements with qualified professionals before real-world use. No GST rates, invoice layouts, or FSSAI workflows are assumed in this PRD.

Business documents required for manufacturer and retailer verification are also unspecified. Verification remains a manual admin review of submitted business information. Do not store real identity documents in the demo.

## 12. Security and non-functional requirements

- Responsive layouts for desktop, tablet, and mobile.
- Accessible forms, clear validation, and helpful empty/error/loading states.
- Secure password hashing and session/token handling.
- Server-side role-, business-, and assignment-scoped authorisation.
- Validate all untrusted input on the backend.
- Enforce business/tenant data isolation.
- Use database transactions for order creation, stock reservation, and other multi-step critical operations.
- Prevent duplicate order submissions where practical.
- Maintain audit history for important inventory, order, and payment state changes.
- Prevent negative available stock and overselling.
- Environment-based configuration; secrets must not be committed.
- Useful API documentation and setup instructions.
- In-app and email notifications for key account, order, fulfilment, delivery, and complaint events. Email may use a sandbox/demo provider during development.
- English is the initial interface language. Keep text and formatting architecture ready for future Indian-language localisation; translation is not part of the MVP.
- Automated tests should cover core business rules and API workflows.

## 13. Technology stack

- **Frontend:** React + TypeScript
- **Styling/components:** Tailwind CSS + shadcn/ui
- **Data fetching:** TanStack Query
- **Backend:** Node.js + NestJS
- **API:** REST
- **Database:** PostgreSQL
- **ORM/migrations:** Prisma
- **Authentication:** JWT with role-based access control, plus business and assignment scope
- **Design:** Figma
- **API testing:** Postman
- **Version control:** Git + GitHub

## 14. MVP scope and success criteria

### MVP scope

The portfolio MVP covers business registration and manual verification, role/business-scoped access, manufacturer units and retailer branches, dairy catalogue products and variants, wholesale tiers, unit- and batch-level inventory, single-manufacturer orders, single-unit fulfilment, simulated hybrid payments, invoice records, delivery coordination, complaint records, dashboards, search/discovery, and in-app/email notifications as described in this PRD.

The MVP does not operate a real dairy business, hold funds, process real payments, automate refunds, provide a full ERP, allocate production units automatically, optimise routes, forecast demand, integrate deeply with every logistics provider, or support multi-country operations.

### Initial success criteria

- A manufacturer can register, create multiple production units, and publish a product with variants and tiered pricing.
- A retailer can register, create multiple branches, and place an order with one manufacturer.
- The manufacturer can accept the order and select a production unit.
- The system rejects allocation when available stock is insufficient.
- A successful allocation reserves stock without allowing overselling under concurrent requests.
- The manufacturer can complete the order using either delivery mode.
- Both parties can view the correct order status and history.
- Tests cover the critical ordering, pricing, and inventory rules.
- The application is deployed with a documented demo flow.

## 15. Future enhancements

Future work may include email invitations, a real payment gateway, legally reviewed credit and collection workflows, delivery service areas, distance-based delivery pricing, deeper logistics integrations, automated production-unit allocation, route optimisation, predictive demand forecasting, multi-country operations, custom per-staff permission flags, and Indian-language translation. These are outside the MVP. Real email delivery, evidence storage, tax, and regulatory processes require validation before production use.

## 16. Approved interpretations

These decisions were reviewed and accepted for the MVP:

1. **Price tiers.** Use the tier with the highest minimum quantity that the ordered quantity qualifies for.
2. **Statuses.** Use the approved order statuses. Keep order, payment, and delivery statuses independent.
3. **FEFO.** Reserve stock from batches with the earliest expiry dates first, inside the one selected production unit.
4. **Delivery charge.** The manufacturer defines the charge and conditions. The charge is shown before checkout, included in the order total, and snapshotted. No distance calculation.
5. **Credit.** The manufacturer approves a retailer, defines terms, and may set a limit. A configured limit is enforced.
6. **Location search.** Use the manufacturer’s registered city and state. Do not treat it as delivery coverage.
7. **Membership.** One user belongs to one business.
8. **Staff.** Owners create staff accounts and assign production units or branches. Keep room for invitations later.

Prepaid allocation also waits for a recorded simulated payment. Acceptance may occur before that payment. These status rules are recorded here so implementation does not treat them as implied.

## 17. Open questions and unresolved decisions

The following remain open. Later design documents may leave a field for them, but they must not fill in an answer:

- Which packaging sizes and sale units should be seeded in the demo catalogue?
- What quantity-increment values apply, and what divisibility rule should checkout enforce?
- Should allocation refuse a batch that is already past its expiry date? FEFO orders batches by expiry, but no rule currently forbids reserving expired stock.
- Which geographic service areas apply? The MVP does not enforce them.
- What cancellation fees, post-dispatch cut-offs, restock rules, returns, damaged-goods compensation, and short-delivery rules apply beyond the confirmed cancellation and complaint behaviour?
- Which business documents are required for verification?
- What exact GST invoice fields and tax calculations are required?
- What FSSAI or other food-safety obligations apply outside this portfolio demo?
- What happens when a credit due date passes? Limits, terms, due dates, and balances are already specified; overdue blocks, interest, and collections are not.
- What should a recorded simulated prepaid payment do if the order is later cancelled? Automated refunds are out of scope.
- Can an order leave `exception`, and can a suspended business continue in-flight fulfilment?
- Are individual staff permissions customisable, or do all staff of a role share the fixed access in the permission matrix? The MVP uses the fixed role access.
- What exact email invitation and acceptance flow should replace direct staff creation later?

Confirmed and not reopened here: hybrid simulated payments; one fulfilling production unit; FEFO reservation; configurable batch and expiry applicability; manufacturer-defined delivery charges; one user and one business; direct staff creation for the initial version. Packaging, sale units, storage, and shelf-life may still vary by category and will be modelled when those rules are finalised.

## 18. Delivery approach

1. Complete product rules and PRD.
2. Model database entities, relationships, and constraints.
3. Define API contracts and permission matrix.
4. Design user journeys, wireframes, and design system.
5. Scaffold repository and development environments.
6. Implement backend foundations and database migrations.
7. Build frontend workflows.
8. Integrate, test, and harden critical flows.
9. Deploy and document the portfolio demo.
