import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isDemoRepositoryEnabled, requestApi, type AuthSession } from '../lib/api';
import { ReadOnlyBusinessOverview, StaffIdentityBanner, StaffPermissionNotice } from './StaffAccessUI';

export type ManufacturerAddress = {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
};

export type ManufacturerBusiness = {
  id: string;
  type: 'manufacturer' | 'retailer';
  legalName: string;
  displayName: string;
  email: string;
  phone: string;
  status: string;
  submittedDetails: string;
  gstin: string | null;
  fssaiNumber: string | null;
  expiryAlertLeadDays: number | null;
  registeredAddress: ManufacturerAddress;
};

export type ManufacturerLocation = {
  id: string;
  name: string;
  status: string;
  address: ManufacturerAddress;
  contactName: string;
  contactPhone: string;
};

export type ManufacturerProduct = {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'draft' | 'published';
  sku: string;
  unit: string;
  moq: number;
  tiers: Array<{ minimumQuantity: number; unitPricePaise: number }>;
  batches: Array<{ id: string; lot: string; expiryDate: string; onHand: number; reserved: number }>;
};

export type ManufacturerOrder = {
  id: string;
  orderNumber: string;
  manufacturerName: string;
  retailerName: string;
  branchName: string;
  items: Array<{ productName: string; sku: string; quantity: number; unitPricePaise: number; lineTotalPaise: number }>;
  subtotalPaise: number;
  deliveryChargePaise: number;
  totalPaise: number;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  deliveryStatus: string;
  deliveryMode: string;
  trackingReference: string | null;
  productionUnitName: string | null;
  history: Array<{ status: string; label: string; at: string }>;
};

export type ManufacturerSection =
  | 'Overview'
  | 'Products'
  | 'Inventory'
  | 'Orders'
  | 'Dispatch'
  | 'Deliveries'
  | 'Production units'
  | 'Business Profile';

type Feedback = { type: 'error' | 'success'; message: string };

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getProductImagePath(product: Pick<ManufacturerProduct, 'name' | 'category'>): string | null {
  const haystack = `${product.category} ${product.name}`.toLowerCase();
  if (haystack.includes('buttermilk')) return '/assets/products/milko-buttermilk.svg';
  if (haystack.includes('paneer')) return '/assets/products/milko-malai-paneer.jpg';
  if (haystack.includes('curd') || haystack.includes('yoghurt') || haystack.includes('yogurt')) {
    return '/assets/products/freshfields-curd.jpg';
  }
  if (haystack.includes('cheese')) return '/assets/products/freshfields-cheese.jpg';
  if (haystack.includes('ghee')) return '/assets/products/puredairy-cow-ghee.jpg';
  if (haystack.includes('butter')) return '/assets/products/puredairy-table-butter.jpg';
  if (haystack.includes('milk')) return '/assets/products/milko-toned-milk.jpg';
  return null;
}

function getBatchExpiryState(expiryDate: string, leadDays = 5): { label: string; tone: 'approved' | 'pending_review' | 'rejected'; daysLeft: number } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parsed = new Date(`${expiryDate}T00:00:00`);
  const diffDays = Math.ceil((parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (Number.isNaN(diffDays)) {
    return { label: 'Check date', tone: 'pending_review', daysLeft: 0 };
  }
  if (diffDays < 0) {
    return { label: 'Expired', tone: 'rejected', daysLeft: diffDays };
  }
  if (diffDays <= leadDays) {
    return { label: diffDays === 0 ? 'Expires today' : `Expires in ${diffDays}d`, tone: 'pending_review', daysLeft: diffDays };
  }
  return { label: 'Healthy shelf life', tone: 'approved', daysLeft: diffDays };
}

function orderStatusBadgeClass(status: string): string {
  if (status === 'completed' || status === 'delivered') return 'status-approved';
  if (status === 'rejected' || status === 'failed') return 'status-rejected';
  return 'status-pending_review';
}

/* ==========================================================================
   1. Manufacturer Overview Dashboard
   ========================================================================== */
export function ManufacturerOverviewPanel({
  session,
  business,
  businessLoading,
  needsBusinessSetup,
  businessError,
  locationCount,
  locationsLoading,
  locationsError,
  onOpenProfile,
  onNavigateSection,
}: {
  session: AuthSession;
  business?: ManufacturerBusiness;
  businessLoading: boolean;
  needsBusinessSetup: boolean;
  businessError?: string;
  locationCount?: number;
  locationsLoading: boolean;
  locationsError?: string;
  onOpenProfile: () => void;
  onNavigateSection: (section: ManufacturerSection) => void;
}) {
  const demoEnabled = isDemoRepositoryEnabled();
  const isStaff = session.user.role === 'manufacturer_staff';

  const productsQuery = useQuery({
    queryKey: ['demo-products'],
    queryFn: () => requestApi<ManufacturerProduct[]>('/products', session.accessToken),
    enabled: demoEnabled,
  });

  const inventoryQuery = useQuery({
    queryKey: ['demo-inventory'],
    queryFn: () => requestApi<ManufacturerProduct[]>('/inventory', session.accessToken),
    enabled: demoEnabled,
  });

  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<ManufacturerOrder[]>('/orders', session.accessToken),
    enabled: demoEnabled,
  });

  const products = productsQuery.data ?? [];
  const inventory = inventoryQuery.data ?? [];
  const orders = ordersQuery.data ?? [];

  const publishedCount = products.filter((p) => p.status === 'published').length;
  const draftCount = products.filter((p) => p.status === 'draft').length;

  const alertLeadDays = business?.expiryAlertLeadDays ?? 5;
  const inventoryAlerts = inventory.reduce((count, product) => {
    const available = product.batches.reduce((sum, b) => sum + Math.max(0, b.onHand - b.reserved), 0);
    const hasExpiringBatch = product.batches.some((b) => {
      const state = getBatchExpiryState(b.expiryDate, alertLeadDays);
      return b.onHand - b.reserved > 0 && state.tone !== 'approved';
    });
    if (available === 0 || available < product.moq || hasExpiringBatch) {
      return count + 1;
    }
    return count;
  }, 0);

  const awaitingDispatchCount = orders.filter((o) =>
    ['submitted', 'accepted', 'reserved', 'processing'].includes(o.status),
  ).length;
  const inTransitCount = orders.filter((o) => o.status === 'dispatched').length;

  const orderStages = [
    { key: 'submitted', label: 'Submitted', count: orders.filter((o) => o.status === 'submitted').length },
    { key: 'accepted', label: 'Accepted', count: orders.filter((o) => o.status === 'accepted').length },
    { key: 'reserved', label: 'FEFO Reserved', count: orders.filter((o) => o.status === 'reserved').length },
    { key: 'processing', label: 'Processing', count: orders.filter((o) => o.status === 'processing').length },
    { key: 'dispatched', label: 'Dispatched', count: orders.filter((o) => o.status === 'dispatched').length },
    { key: 'completed', label: 'Completed', count: orders.filter((o) => o.status === 'completed').length },
  ];
  const maxStageCount = Math.max(1, ...orderStages.map((s) => s.count));

  const recentActivity = orders
    .flatMap((order) =>
      order.history.map((event) => ({
        orderId: order.id,
        orderNumber: order.orderNumber,
        retailerName: order.retailerName,
        ...event,
      })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  return (
    <div className="workspace-content">
      <StaffIdentityBanner session={session} workspaceType="manufacturer" businessName={business?.displayName} />

      {business?.status === 'pending_review' && (
        <div className="review-notice">
          Your business is awaiting review. Marketplace operations become available when the required services are connected and the business review is complete.
        </div>
      )}

      {needsBusinessSetup && !businessLoading && (
        isStaff ? (
          <StaffPermissionNotice
            title="Business profile is not linked"
            message="Ask your business owner to finish organization setup before using business-linked modules."
          />
        ) : (
          <div className="review-notice">
            Create your manufacturer business profile to begin workspace setup.{' '}
            <button type="button" className="inline-link" onClick={onOpenProfile}>
              Open Business Profile
            </button>
          </div>
        )
      )}

      <div className="workspace-summary-grid">
        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Production units</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <strong>
            {businessLoading || locationsLoading
              ? '…'
              : locationsError
                ? 'Unavailable'
                : needsBusinessSetup
                  ? '—'
                  : (locationCount ?? 0)}
          </strong>
          <span>{locationsError ?? (business ? 'Active plant locations' : 'Complete business setup to begin')}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Active products</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M4 6.5 10 3l6 3.5v7L10 17l-6-3.5v-7Z" strokeLinejoin="round" />
                <path d="M10 10v7M10 10l6-3.5M10 10 4 6.5" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (productsQuery.isLoading ? '…' : publishedCount) : 'Not available'}</strong>
          <span>
            {demoEnabled
              ? `${products.length} total (${draftCount} draft)`
              : 'Product catalogue API is not implemented'}
          </span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Low-stock &amp; expiry alerts</p>
            <span className={`mfg-kpi-icon ${demoEnabled && inventoryAlerts > 0 ? 'mfg-kpi-icon-warn' : ''}`} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M10 3.5 17 16H3L10 3.5Z" strokeLinejoin="round" />
                <path d="M10 8.5v3.5M10 14h.01" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (inventoryQuery.isLoading ? '…' : inventoryAlerts) : 'Not available'}</strong>
          <span>
            {demoEnabled
              ? inventoryAlerts > 0
                ? 'SKUs needing replenishment or FEFO attention'
                : 'All batches within healthy thresholds'
              : 'Inventory API is not implemented'}
          </span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Orders awaiting dispatch</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M2.5 5.5h9v8h-9v-8Zm9 3h3.2l2.3 2.5v2.5h-5.5v-5Z" strokeLinejoin="round" />
                <circle cx="6" cy="14.5" r="1.5" />
                <circle cx="14.5" cy="14.5" r="1.5" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (ordersQuery.isLoading ? '…' : awaitingDispatchCount) : 'Not available'}</strong>
          <span>
            {demoEnabled
              ? `${inTransitCount} currently dispatched`
              : 'Order API is not implemented'}
          </span>
        </article>
      </div>

      {businessError && <ErrorNotice message={businessError} />}
      {locationsError && <ErrorNotice message={locationsError} />}

      {demoEnabled && (
        <div className="mfg-overview-grid">
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Fulfillment pipeline</p>
                <h2>Order stage distribution</h2>
              </div>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigateSection('Orders')}>
                Manage orders
              </button>
            </div>
            {ordersQuery.isLoading && <LoadingNotice />}
            {!ordersQuery.isLoading && orders.length === 0 && (
              <p className="empty-state">No orders have been submitted yet.</p>
            )}
            {!ordersQuery.isLoading && orders.length > 0 && (
              <div className="mfg-bar-chart" role="list" aria-label="Orders by fulfillment stage">
                {orderStages.map((stage) => (
                  <div className="mfg-bar-row" role="listitem" key={stage.key}>
                    <div className="mfg-bar-meta">
                      <span>{stage.label}</span>
                      <strong className="tabular-nums">{stage.count}</strong>
                    </div>
                    <div className="mfg-bar-track" aria-hidden="true">
                      <div
                        className="mfg-bar-fill"
                        style={{ width: `${stage.count === 0 ? 0 : Math.max(8, (stage.count / maxStageCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Stock &amp; FEFO health</p>
                <h2>Inventory availability</h2>
              </div>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigateSection('Inventory')}>
                Stock ledger
              </button>
            </div>
            {inventoryQuery.isLoading && <LoadingNotice />}
            {!inventoryQuery.isLoading && inventory.length === 0 && (
              <p className="empty-state">No products in inventory yet.</p>
            )}
            {!inventoryQuery.isLoading && inventory.length > 0 && (
              <div className="mfg-stock-summary-list">
                {inventory.map((product) => {
                  const totalOnHand = product.batches.reduce((sum, b) => sum + b.onHand, 0);
                  const totalReserved = product.batches.reduce((sum, b) => sum + b.reserved, 0);
                  const available = Math.max(0, totalOnHand - totalReserved);
                  const sortedBatches = [...product.batches]
                    .filter((b) => b.onHand - b.reserved > 0)
                    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
                  const nextFefo = sortedBatches[0];
                  const expiryState = nextFefo ? getBatchExpiryState(nextFefo.expiryDate, alertLeadDays) : null;
                  const availablePct = totalOnHand > 0 ? (available / totalOnHand) * 100 : 0;

                  return (
                    <div className="mfg-stock-summary-row" key={product.id}>
                      <div className="mfg-stock-summary-top">
                        <div>
                          <strong>{product.name}</strong>
                          <span>
                            {product.sku} · {available} available / {totalReserved} reserved
                          </span>
                        </div>
                        {expiryState ? (
                          <span className={`business-status status-${expiryState.tone}`}>
                            FEFO: {nextFefo.lot} ({expiryState.label})
                          </span>
                        ) : (
                          <span className="business-status status-rejected">No stock</span>
                        )}
                      </div>
                      <div className="mfg-stock-meter" aria-hidden="true">
                        <div className="mfg-stock-meter-fill" style={{ width: `${availablePct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="workspace-card mfg-overview-wide">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Audit trail</p>
                <h2>Recent order &amp; dispatch activity</h2>
              </div>
              <button type="button" className="button button-ghost button-sm" onClick={() => onNavigateSection('Deliveries')}>
                Deliveries
              </button>
            </div>
            {ordersQuery.isLoading && <LoadingNotice />}
            {!ordersQuery.isLoading && recentActivity.length === 0 && (
              <p className="empty-state">No recent order activity recorded.</p>
            )}
            {!ordersQuery.isLoading && recentActivity.length > 0 && (
              <ol className="mfg-activity-feed">
                {recentActivity.map((item, idx) => (
                  <li className="mfg-activity-item" key={`${item.orderId}-${item.at}-${idx}`}>
                    <span className="mfg-activity-dot" aria-hidden="true" />
                    <div className="mfg-activity-body">
                      <div className="mfg-activity-title">
                        <strong>{item.orderNumber}</strong>
                        <span>{item.retailerName}</span>
                        <span className={`business-status ${orderStatusBadgeClass(item.status)}`}>
                          {formatStatusLabel(item.status)}
                        </span>
                      </div>
                      <p>{item.label}</p>
                    </div>
                    <time className="mfg-activity-time" dateTime={item.at}>
                      {new Date(item.at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">Workspace status</p>
            <h2>{business?.displayName ?? (needsBusinessSetup ? 'Business setup required' : 'Business profile unavailable')}</h2>
          </div>
          {business && <span className={`business-status status-${business.status}`}>{formatStatusLabel(business.status)}</span>}
        </div>
        <p className="mfg-status-copy">
          {business
            ? demoEnabled
              ? `Business profile status: ${formatStatusLabel(business.status)}. Catalogue, inventory batches, and order dispatch workflows are active in demo mode.`
              : `Business profile status: ${formatStatusLabel(business.status)}. Product, inventory and order records are not available in the current backend.`
            : needsBusinessSetup
              ? 'Use Business Profile to register your organization with the existing DairyLink business API.'
              : businessError ?? 'Your business profile is being loaded.'}
        </p>
        <div className="mfg-quick-actions">
          <button type="button" className="button button-secondary" onClick={onOpenProfile}>
            {isStaff ? 'View Business Profile' : 'Business Profile'}
          </button>
          <button type="button" className="button button-ghost" onClick={() => onNavigateSection('Production units')}>
            Production units
          </button>
          {demoEnabled && (
            <button type="button" className="button button-primary" onClick={() => onNavigateSection('Products')}>
              Manage catalogue
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

/* ==========================================================================
   2. Manufacturer Products Panel
   ========================================================================== */
export function ManufacturerProductsPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  const productsQuery = useQuery({
    queryKey: ['demo-products'],
    queryFn: () => requestApi<ManufacturerProduct[]>('/products', session.accessToken),
  });

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setIsSaving(true);
    setFeedback(null);
    try {
      await requestApi('/products', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({
          name: String(data.get('name') ?? '').trim(),
          category: String(data.get('category') ?? '').trim(),
          description: String(data.get('description') ?? '').trim(),
          sku: String(data.get('sku') ?? '').trim(),
          unit: String(data.get('unit') ?? '').trim(),
          moq: Number(data.get('moq')),
          tiers: [
            {
              minimumQuantity: Number(data.get('tierQuantity')),
              unitPricePaise: Math.round(Number(data.get('tierPrice')) * 100),
            },
          ],
        }),
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Product created as a draft.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-products'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    } finally {
      setIsSaving(false);
    }
  }

  async function publish(product: ManufacturerProduct) {
    setFeedback(null);
    try {
      await requestApi(`/products/${product.id}/publish`, session.accessToken, { method: 'POST' });
      setFeedback({ type: 'success', message: `${product.name} is now published.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-products'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  const allProducts = productsQuery.data ?? [];
  const filteredProducts = allProducts.filter((product) => {
    if (statusFilter !== 'all' && product.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      product.name.toLowerCase().includes(q) ||
      product.sku.toLowerCase().includes(q) ||
      product.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="workspace-content">
      <div className="mfg-two-col-layout">
        <section className="workspace-card mfg-sticky-card">
          <p className="eyebrow eyebrow-dark">Product catalogue</p>
          <h2>Create a dairy product</h2>
          <p className="workspace-muted">New products start as drafts until stock is received and published.</p>
          <form className="workspace-form" onSubmit={handleCreate}>
            <div className="workspace-form-grid">
              <label className="form-field form-field-wide">
                <span>Product name</span>
                <input name="name" placeholder="Full Cream Fresh Milk" required />
              </label>
              <label className="form-field">
                <span>Category</span>
                <input name="category" defaultValue="Milk" required />
              </label>
              <label className="form-field">
                <span>SKU</span>
                <input name="sku" placeholder="MILK-FC-1L" required />
              </label>
              <label className="form-field form-field-wide">
                <span>Sale unit</span>
                <input name="unit" placeholder="1 litre pouch" required />
              </label>
              <label className="form-field">
                <span>Minimum order qty</span>
                <input name="moq" type="number" min="1" defaultValue="20" required />
              </label>
              <label className="form-field">
                <span>Tier min qty</span>
                <input name="tierQuantity" type="number" min="1" defaultValue="20" required />
              </label>
              <label className="form-field form-field-wide">
                <span>Tier unit price (₹)</span>
                <input name="tierPrice" type="number" min="1" step="0.01" defaultValue="52" required />
              </label>
              <label className="form-field form-field-wide">
                <span>Description</span>
                <textarea name="description" rows={2} placeholder="Pasteurized dairy specification for wholesale buyers…" />
              </label>
            </div>
            {feedback && (
              <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
                {feedback.message}
              </p>
            )}
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? 'Creating…' : 'Create draft product'}
            </button>
          </form>
        </section>

        <section className="workspace-card">
          <div className="workspace-card-heading mfg-toolbar-wrap">
            <div>
              <p className="eyebrow eyebrow-dark">Catalogue items</p>
              <h2>Your dairy catalogue</h2>
            </div>
            <span className="record-count">{filteredProducts.length}</span>
          </div>

          <div className="mfg-filter-bar">
            <input
              type="search"
              className="mfg-search-input"
              placeholder="Search by product, SKU, or category…"
              aria-label="Search products"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <div className="mfg-chip-group" role="group" aria-label="Filter products by status">
              {(['all', 'published', 'draft'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`mfg-filter-chip ${statusFilter === status ? 'active' : ''}`}
                  onClick={() => setStatusFilter(status)}
                >
                  {status === 'all' ? 'All' : status === 'published' ? 'Published' : 'Draft'}
                </button>
              ))}
            </div>
          </div>

          {productsQuery.isLoading && <LoadingNotice />}
          {!productsQuery.isLoading && filteredProducts.length === 0 && (
            <p className="empty-state">No products match the current search or filter.</p>
          )}

          <div className="mfg-product-grid">
            {filteredProducts.map((product) => {
              const imagePath = getProductImagePath(product);
              const availableStock = product.batches.reduce((sum, b) => sum + Math.max(0, b.onHand - b.reserved), 0);
              const baseTier = product.tiers[0];

              return (
                <article className="mfg-product-card" key={product.id}>
                  <div className="mfg-product-media">
                    {imagePath ? (
                      <img src={imagePath} alt={product.name} loading="lazy" />
                    ) : (
                      <div className="mfg-product-placeholder" aria-hidden="true">
                        {product.category.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className={`business-status status-${product.status === 'published' ? 'approved' : 'draft'}`}>
                      {product.status}
                    </span>
                  </div>

                  <div className="mfg-product-body">
                    <div className="mfg-product-meta-row">
                      <span className="category-chip">{product.category}</span>
                      <span className="mfg-sku-tag tabular-nums">{product.sku}</span>
                    </div>

                    <h3>{product.name}</h3>
                    {product.description && <p className="mfg-product-desc">{product.description}</p>}

                    <dl className="mfg-spec-grid">
                      <div>
                        <dt>Sale unit</dt>
                        <dd>{product.unit}</dd>
                      </div>
                      <div>
                        <dt>MOQ</dt>
                        <dd className="tabular-nums">{product.moq} units</dd>
                      </div>
                      <div>
                        <dt>Base price</dt>
                        <dd className="tabular-nums">{baseTier ? formatInr(baseTier.unitPricePaise) : '—'}</dd>
                      </div>
                      <div>
                        <dt>Available</dt>
                        <dd className="tabular-nums">{availableStock} units</dd>
                      </div>
                    </dl>

                    {product.tiers.length > 0 && (
                      <div className="mfg-tier-box">
                        <span className="mfg-tier-heading">Wholesale tiers</span>
                        <div className="mfg-tier-list">
                          {product.tiers.map((tier, index) => (
                            <span className="mfg-tier-pill tabular-nums" key={`${product.id}-tier-${index}`}>
                              {tier.minimumQuantity}+ units: <strong>{formatInr(tier.unitPricePaise)}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mfg-product-actions">
                      {product.status === 'draft' ? (
                        <button type="button" className="button button-primary button-sm" onClick={() => publish(product)}>
                          Publish product
                        </button>
                      ) : (
                        <span className="mfg-published-note">Visible to verified retailers</span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ==========================================================================
   3. Manufacturer Inventory & FEFO Ledger Panel
   ========================================================================== */
export function ManufacturerInventoryPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [stockFilter, setStockFilter] = useState<'all' | 'alerts' | 'empty'>('all');

  const productsQuery = useQuery({
    queryKey: ['demo-inventory'],
    queryFn: () => requestApi<ManufacturerProduct[]>('/inventory', session.accessToken),
  });

  async function receiveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback(null);
    try {
      await requestApi('/inventory/receipt', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({
          productId: String(data.get('productId')),
          quantity: Number(data.get('quantity')),
          lot: String(data.get('lot')),
          expiryDate: String(data.get('expiryDate')),
        }),
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Stock receipt recorded.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-inventory'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  const products = productsQuery.data ?? [];
  const totalAvailable = products.reduce(
    (sum, p) => sum + p.batches.reduce((bSum, b) => bSum + Math.max(0, b.onHand - b.reserved), 0),
    0,
  );
  const totalReserved = products.reduce(
    (sum, p) => sum + p.batches.reduce((bSum, b) => bSum + b.reserved, 0),
    0,
  );
  const expiringOrExpiredBatches = products.reduce(
    (sum, p) =>
      sum +
      p.batches.filter((b) => b.onHand - b.reserved > 0 && getBatchExpiryState(b.expiryDate).tone !== 'approved').length,
    0,
  );

  const visibleProducts = products.filter((product) => {
    const available = product.batches.reduce((sum, b) => sum + Math.max(0, b.onHand - b.reserved), 0);
    const hasAlert =
      available < product.moq ||
      product.batches.some((b) => b.onHand - b.reserved > 0 && getBatchExpiryState(b.expiryDate).tone !== 'approved');
    if (stockFilter === 'alerts') return hasAlert;
    if (stockFilter === 'empty') return available === 0;
    return true;
  });

  return (
    <div className="workspace-content">
      <div className="mfg-mini-stats">
        <div className="mfg-mini-stat">
          <span>Tracked SKUs</span>
          <strong className="tabular-nums">{products.length}</strong>
        </div>
        <div className="mfg-mini-stat">
          <span>Available units</span>
          <strong className="tabular-nums">{totalAvailable}</strong>
        </div>
        <div className="mfg-mini-stat">
          <span>Reserved for orders</span>
          <strong className="tabular-nums">{totalReserved}</strong>
        </div>
        <div className="mfg-mini-stat">
          <span>Expiry attention batches</span>
          <strong className="tabular-nums">{expiringOrExpiredBatches}</strong>
        </div>
      </div>

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Production-unit inventory</p>
            <h2>Receive stock</h2>
          </div>
          <span className="dl-badge dl-badge-approved">FEFO allocation active</span>
        </div>
        <p className="workspace-muted">
          Orders reserve inventory automatically from the earliest expiring batch first (First-Expired, First-Out).
        </p>
        <form className="workspace-form" onSubmit={receiveStock}>
          <div className="mfg-receipt-grid">
            <label className="form-field">
              <span>Product</span>
              <select name="productId" required>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({product.sku})
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Quantity</span>
              <input name="quantity" type="number" min="1" placeholder="100" required />
            </label>
            <label className="form-field">
              <span>Lot / batch reference</span>
              <input name="lot" placeholder="TM-2612" required />
            </label>
            <label className="form-field">
              <span>Expiry date</span>
              <input name="expiryDate" type="date" required />
            </label>
          </div>
          {feedback && (
            <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
              {feedback.message}
            </p>
          )}
          <div>
            <button className="button button-primary" type="submit">
              Record stock receipt
            </button>
          </div>
        </form>
      </section>

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Available batches (FEFO order)</p>
            <h2>Stock ledger</h2>
          </div>
          <div className="mfg-chip-group" role="group" aria-label="Filter inventory">
            <button
              type="button"
              className={`mfg-filter-chip ${stockFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStockFilter('all')}
            >
              All SKUs
            </button>
            <button
              type="button"
              className={`mfg-filter-chip ${stockFilter === 'alerts' ? 'active' : ''}`}
              onClick={() => setStockFilter('alerts')}
            >
              Low stock / expiring
            </button>
            <button
              type="button"
              className={`mfg-filter-chip ${stockFilter === 'empty' ? 'active' : ''}`}
              onClick={() => setStockFilter('empty')}
            >
              Out of stock
            </button>
          </div>
        </div>

        {productsQuery.isLoading && <LoadingNotice />}
        {!productsQuery.isLoading && visibleProducts.length === 0 && (
          <p className="empty-state">No inventory items match this filter.</p>
        )}

        <div className="mfg-ledger-stack">
          {visibleProducts.map((product) => {
            const sortedBatches = [...product.batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
            const availableTotal = product.batches.reduce((sum, b) => sum + Math.max(0, b.onHand - b.reserved), 0);
            const reservedTotal = product.batches.reduce((sum, b) => sum + b.reserved, 0);
            const nextFefoBatchId = sortedBatches.find((b) => b.onHand - b.reserved > 0)?.id;
            const lowStock = availableTotal === 0 || availableTotal < product.moq;

            return (
              <div key={product.id} className="mfg-ledger-group">
                <div className="mfg-ledger-header">
                  <div>
                    <strong>{product.name}</strong>
                    <span>
                      {product.sku} · {product.unit} · MOQ {product.moq}
                    </span>
                  </div>
                  <div className="mfg-ledger-badges">
                    <span className={`business-status ${lowStock ? 'status-rejected' : 'status-approved'}`}>
                      {availableTotal === 0 ? 'Out of stock' : lowStock ? `Low stock (${availableTotal})` : `${availableTotal} available`}
                    </span>
                    {reservedTotal > 0 && <span className="business-status status-pending_review">{reservedTotal} reserved</span>}
                  </div>
                </div>

                {sortedBatches.length > 0 ? (
                  <div className="dl-table-wrap">
                    <table className="dl-table">
                      <thead>
                        <tr>
                          <th>Lot / Batch</th>
                          <th>Expiry date</th>
                          <th>Shelf-life status</th>
                          <th>On hand</th>
                          <th>Reserved</th>
                          <th>Available</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedBatches.map((batch) => {
                          const available = batch.onHand - batch.reserved;
                          const expiry = getBatchExpiryState(batch.expiryDate);
                          const isNextFefo = batch.id === nextFefoBatchId;

                          return (
                            <tr key={batch.id}>
                              <td>
                                <div className="mfg-lot-cell">
                                  <strong>{batch.lot}</strong>
                                  {isNextFefo && <span className="mfg-fefo-pill">Next FEFO</span>}
                                </div>
                              </td>
                              <td className="tabular-nums">{batch.expiryDate}</td>
                              <td>
                                <span className={`business-status status-${expiry.tone}`}>{expiry.label}</span>
                              </td>
                              <td className="tabular-nums">{batch.onHand}</td>
                              <td className="tabular-nums">{batch.reserved}</td>
                              <td className="tabular-nums">
                                <strong>{available}</strong>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty-state">No stock batches recorded for this SKU.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ==========================================================================
   4 & 5. Manufacturer Orders, Dispatch & Deliveries Panel
   ========================================================================== */
export function ManufacturerOrdersPanel({ session, section }: { session: AuthSession; section: string }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [deliveryCharge, setDeliveryCharge] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active');

  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<ManufacturerOrder[]>('/orders', session.accessToken),
  });
  const settingsQuery = useQuery({
    queryKey: ['demo-delivery-settings'],
    queryFn: () => requestApi<{ chargePaise: number; conditionsNote: string }>('/delivery-settings', session.accessToken),
  });

  async function action(
    order: ManufacturerOrder,
    actionName: 'accept' | 'reject' | 'reserve' | 'process' | 'dispatch',
    extra: Record<string, unknown> = {},
  ) {
    setFeedback(null);
    try {
      await requestApi(`/orders/${order.id}/${actionName}`, session.accessToken, {
        method: 'POST',
        body: JSON.stringify(extra),
      });
      setFeedback({ type: 'success', message: `${order.orderNumber}: ${actionName} completed.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['demo-inventory'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  async function saveDeliverySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    try {
      await requestApi('/delivery-settings', session.accessToken, {
        method: 'PUT',
        body: JSON.stringify({
          chargePaise: Math.round(Number(deliveryCharge || (settingsQuery.data ? settingsQuery.data.chargePaise / 100 : 50)) * 100),
          minimumOrderPaise: null,
          conditionsNote: deliveryNote || settingsQuery.data?.conditionsNote || '',
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['demo-delivery-settings'] });
      setFeedback({ type: 'success', message: 'Delivery charge settings saved.' });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  async function updateDeliveryStatus(
    order: ManufacturerOrder,
    status: 'in_transit' | 'delivered' | 'failed',
    trackingReference: string,
  ) {
    setFeedback(null);
    try {
      await requestApi(`/orders/${order.id}/delivery`, session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ status, trackingReference }),
      });
      setFeedback({ type: 'success', message: `Delivery marked ${formatStatusLabel(status)}.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  const allOrders = ordersQuery.data ?? [];

  const stageOrders = allOrders.filter((order) => {
    if (section === 'Dispatch') {
      return ['accepted', 'reserved', 'processing'].includes(order.status);
    }
    if (section === 'Deliveries') {
      return ['dispatched', 'completed'].includes(order.status);
    }
    if (statusFilter === 'active') {
      return order.status !== 'completed' && order.status !== 'rejected';
    }
    if (statusFilter === 'all') {
      return true;
    }
    return order.status === statusFilter;
  });

  const filteredOrders = stageOrders.filter((order) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      order.orderNumber.toLowerCase().includes(q) ||
      order.retailerName.toLowerCase().includes(q) ||
      order.branchName.toLowerCase().includes(q) ||
      (order.trackingReference?.toLowerCase().includes(q) ?? false)
    );
  });

  function renderOrderActions(order: ManufacturerOrder) {
    return (
      <div className="admin-actions">
        {order.status === 'submitted' && (
          <>
            <button type="button" className="button button-primary" onClick={() => action(order, 'accept')}>
              Accept
            </button>
            <button type="button" className="button button-secondary" onClick={() => action(order, 'reject')}>
              Reject
            </button>
          </>
        )}
        {order.status === 'accepted' && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => action(order, 'reserve', { productionUnitId: 'unit-a' })}
          >
            Reserve FEFO
          </button>
        )}
        {order.status === 'reserved' && (
          <button type="button" className="button button-primary" onClick={() => action(order, 'process')}>
            Process
          </button>
        )}
        {order.status === 'processing' && (
          <button
            type="button"
            className="button button-primary"
            onClick={() =>
              action(order, 'dispatch', {
                deliveryMode: 'manufacturer_managed',
                trackingReference: `MAN-${order.orderNumber}`,
              })
            }
          >
            Dispatch
          </button>
        )}
        {order.status === 'dispatched' && (
          <>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => updateDeliveryStatus(order, 'in_transit', `MAN-${order.orderNumber}`)}
            >
              In transit
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => updateDeliveryStatus(order, 'delivered', `MAN-${order.orderNumber}`)}
            >
              Delivered
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => updateDeliveryStatus(order, 'failed', `MAN-${order.orderNumber}`)}
            >
              Failed
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="workspace-content">
      {section === 'Deliveries' && (
        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Delivery configuration</p>
              <h2>Manual delivery settings</h2>
            </div>
            {settingsQuery.data && (
              <span className="dl-badge dl-badge-approved tabular-nums">
                Current charge: {formatInr(settingsQuery.data.chargePaise)}
              </span>
            )}
          </div>
          <form className="workspace-form" onSubmit={saveDeliverySettings}>
            <div className="workspace-form-grid">
              <label className="form-field">
                <span>Delivery charge (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={deliveryCharge || (settingsQuery.data ? (settingsQuery.data.chargePaise / 100).toString() : '50')}
                  onChange={(event) => setDeliveryCharge(event.target.value)}
                />
              </label>
              <label className="form-field">
                <span>Conditions</span>
                <input
                  value={deliveryNote || settingsQuery.data?.conditionsNote || ''}
                  onChange={(event) => setDeliveryNote(event.target.value)}
                />
              </label>
            </div>
            <div>
              <button className="button button-primary" type="submit">
                Save delivery settings
              </button>
            </div>
          </form>
        </section>
      )}

      {section === 'Dispatch' && (
        <div className="mfg-mini-stats mfg-mini-stats-3">
          <div className="mfg-mini-stat">
            <span>Awaiting FEFO reservation</span>
            <strong className="tabular-nums">{allOrders.filter((o) => o.status === 'accepted').length}</strong>
          </div>
          <div className="mfg-mini-stat">
            <span>Reserved &amp; ready to process</span>
            <strong className="tabular-nums">{allOrders.filter((o) => o.status === 'reserved').length}</strong>
          </div>
          <div className="mfg-mini-stat">
            <span>Processing for dispatch</span>
            <strong className="tabular-nums">{allOrders.filter((o) => o.status === 'processing').length}</strong>
          </div>
        </div>
      )}

      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">{section}</p>
            <h2>
              {section === 'Dispatch'
                ? 'Dispatch staging queue'
                : section === 'Deliveries'
                  ? 'Dispatched & delivered orders'
                  : 'Manufacturer orders'}
            </h2>
          </div>
          <span className="record-count">{filteredOrders.length}</span>
        </div>

        <div className="mfg-filter-bar">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search by order #, retailer, branch, or tracking ref…"
            aria-label="Search orders"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          {section === 'Orders' && (
            <div className="mfg-chip-group" role="group" aria-label="Filter orders by status">
              {[
                { key: 'active', label: 'Active' },
                { key: 'submitted', label: 'Submitted' },
                { key: 'accepted', label: 'Accepted' },
                { key: 'reserved', label: 'Reserved' },
                { key: 'processing', label: 'Processing' },
                { key: 'dispatched', label: 'Dispatched' },
                { key: 'completed', label: 'Completed' },
                { key: 'rejected', label: 'Rejected' },
                { key: 'all', label: 'All' },
              ].map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`mfg-filter-chip ${statusFilter === option.key ? 'active' : ''}`}
                  onClick={() => setStatusFilter(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {ordersQuery.isLoading && <LoadingNotice />}

        {!ordersQuery.isLoading && filteredOrders.length === 0 && (
          <p className="empty-state">
            {section === 'Dispatch'
              ? 'No orders are currently in accepted, reserved, or processing stages.'
              : section === 'Deliveries'
                ? 'No dispatched or completed deliveries yet.'
                : 'No manufacturer orders match this filter.'}
          </p>
        )}

        <div className="mfg-order-stack">
          {filteredOrders.map((order) => {
            const deliveryStages = ['not_started', 'assigned', 'in_transit', 'delivered'];
            const currentDeliveryIndex = deliveryStages.indexOf(order.deliveryStatus);

            return (
              <article className="mfg-order-card" key={order.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong className="tabular-nums">{order.orderNumber}</strong>
                      <span className={`business-status ${orderStatusBadgeClass(order.status)}`}>
                        {formatStatusLabel(order.status)}
                      </span>
                      {order.trackingReference && (
                        <span className="mfg-sku-tag tabular-nums">{order.trackingReference}</span>
                      )}
                    </div>
                    <p className="mfg-order-customer">
                      {order.retailerName} · <span>{order.branchName}</span>
                      {order.productionUnitName && <> · Unit: <span>{order.productionUnitName}</span></>}
                    </p>
                  </div>

                  <div className="mfg-order-total-box">
                    <span>Order total</span>
                    <strong className="tabular-nums">{formatInr(order.totalPaise)}</strong>
                  </div>
                </div>

                <div className="mfg-order-items">
                  {order.items.map((item, index) => (
                    <div className="mfg-order-item-row" key={`${order.id}-item-${index}`}>
                      <div>
                        <strong>{item.productName}</strong>
                        <span>{item.sku}</span>
                      </div>
                      <span className="tabular-nums">
                        {item.quantity} × {formatInr(item.unitPricePaise)} = <strong>{formatInr(item.lineTotalPaise)}</strong>
                      </span>
                    </div>
                  ))}
                </div>

                {section === 'Deliveries' && (
                  <div className="mfg-delivery-progress" aria-label="Delivery progress">
                    {['Assigned', 'In transit', 'Delivered'].map((stepLabel, idx) => {
                      const stepIndex = idx + 1;
                      const reached = order.deliveryStatus !== 'failed' && currentDeliveryIndex >= stepIndex;
                      return (
                        <div className={`mfg-delivery-step ${reached ? 'done' : ''}`} key={stepLabel}>
                          <span className="mfg-delivery-dot" aria-hidden="true" />
                          <span>{stepLabel}</span>
                        </div>
                      );
                    })}
                    {order.deliveryStatus === 'failed' && (
                      <span className="business-status status-rejected">Delivery failed</span>
                    )}
                  </div>
                )}

                <div className="mfg-order-footer">
                  <div className="payment-delivery-row">
                    <span>
                      <small>Payment</small>
                      {formatStatusLabel(order.paymentMethod)} · {formatStatusLabel(order.paymentStatus)}
                    </span>
                    <span>
                      <small>Delivery</small>
                      {formatStatusLabel(order.deliveryStatus)}
                    </span>
                  </div>
                  {renderOrderActions(order)}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ==========================================================================
   6. Manufacturer Production Units Panel
   ========================================================================== */
export function ManufacturerLocationsPanel({
  session,
  locations,
  isLoading,
  error,
  onCreated,
}: {
  session: AuthSession;
  locations?: ManufacturerLocation[];
  isLoading: boolean;
  error?: string;
  onCreated: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const isDemo = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner';
  const canManage = isOwner && !isDemo;
  const liveMode = !isDemoRepositoryEnabled();

  async function toggleStatus(location: ManufacturerLocation) {
    setTogglingId(location.id);
    setFeedback(null);
    try {
      await requestApi(`/production-units/${location.id}`, session.accessToken, {
        method: 'PATCH',
        body: JSON.stringify({ status: location.status === 'active' ? 'inactive' : 'active' }),
      });
      setFeedback({ type: 'success', message: `${location.name} updated.` });
      onCreated();
    } catch (err) {
      setFeedback({ type: 'error', message: formatError(err) });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setIsSaving(true);
    setFeedback(null);
    try {
      await requestApi<ManufacturerLocation>('/production-units', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({
          name: String(formData.get('name') ?? '').trim(),
          contactName: String(formData.get('contactName') ?? '').trim(),
          contactPhone: String(formData.get('contactPhone') ?? '').trim(),
          address: {
            line1: String(formData.get('line1') ?? '').trim(),
            line2: String(formData.get('line2') ?? '').trim() || null,
            city: String(formData.get('city') ?? '').trim(),
            state: String(formData.get('state') ?? '').trim(),
            postalCode: String(formData.get('postalCode') ?? '').trim(),
          },
        }),
      });
      form.reset();
      setFeedback({ type: 'success', message: 'The production unit was added.' });
      onCreated();
    } catch (requestError) {
      setFeedback({ type: 'error', message: formatError(requestError) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Business locations</p>
            <h2>Production units</h2>
          </div>
          <div className="mfg-profile-badges">
            {!isOwner && <span className="dl-badge dl-badge-neutral">Read-only access</span>}
            <span className="record-count">{locations?.length ?? 0}</span>
          </div>
        </div>

        {isLoading && <LoadingNotice />}
        {error && <ErrorNotice message={error} />}
        {!isLoading && !error && locations?.length === 0 && (
          <p className="empty-state">No production units have been added to this business yet.</p>
        )}

        {locations && locations.length > 0 && (
          <div className="mfg-unit-grid">
            {locations.map((location) => (
              <article className="mfg-unit-card" key={location.id}>
                <div className="mfg-unit-card-top">
                  <span className="mfg-kpi-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className={`business-status status-${location.status}`}>{formatStatusLabel(location.status)}</span>
                </div>
                <h3>{location.name}</h3>
                <p className="mfg-unit-address">
                  {location.address.line1}
                  {location.address.line2 ? `, ${location.address.line2}` : ''}
                  <br />
                  {location.address.city}, {location.address.state} {location.address.postalCode}
                </p>
                {(location.contactName || location.contactPhone) && (
                  <div className="mfg-unit-contact">
                    {location.contactName && <span>Contact: <strong>{location.contactName}</strong></span>}
                    {location.contactPhone && <span>{location.contactPhone}</span>}
                  </div>
                )}
                {liveMode && canManage && (
                  <div className="mfg-spaced-notice">
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      disabled={togglingId === location.id}
                      onClick={() => void toggleStatus(location)}
                    >
                      {togglingId === location.id
                        ? 'Updating…'
                        : location.status === 'active'
                          ? 'Set inactive'
                          : 'Activate'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {canManage ? (
        <section className="workspace-card">
          <p className="eyebrow eyebrow-dark">Add location</p>
          <h2>New production unit</h2>
          <form className="workspace-form" onSubmit={handleSubmit}>
            <div className="workspace-form-grid">
              <label className="form-field"><span>Name</span><input name="name" required maxLength={120} /></label>
              <label className="form-field"><span>Contact name</span><input name="contactName" required maxLength={120} /></label>
              <label className="form-field"><span>Contact phone</span><input name="contactPhone" type="tel" required maxLength={32} /></label>
              <label className="form-field form-field-wide"><span>Address</span><input name="line1" required maxLength={200} /></label>
              <label className="form-field"><span>Address line 2 <small>(optional)</small></span><input name="line2" maxLength={200} /></label>
              <label className="form-field"><span>City</span><input name="city" required maxLength={100} /></label>
              <label className="form-field"><span>State</span><input name="state" required maxLength={100} /></label>
              <label className="form-field"><span>Postal code</span><input name="postalCode" required maxLength={16} /></label>
            </div>
            <div>
              <button className="button button-primary" type="submit" disabled={isSaving}>
                {isSaving ? 'Adding…' : 'Add production unit'}
              </button>
            </div>
          </form>
        </section>
      ) : isDemo ? (
        <div className="review-notice">
          Read-only demo: Adding or modifying production units is disabled.
        </div>
      ) : (
        <StaffPermissionNotice
          title="Location management restricted"
          message="Only a business owner can add or configure production units. You can view existing assigned locations above."
        />
      )}
    </div>
  );
}

/* ==========================================================================
   7. Manufacturer Business Profile Panel
   ========================================================================== */
export function ManufacturerProfilePanel({
  session,
  business,
  onSaved,
}: {
  session: AuthSession;
  business?: ManufacturerBusiness;
  onSaved: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const isDemo = Boolean(session.user.isDemo);
  const editable = session.user.role === 'manufacturer_owner' && !isDemo;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSaving(true);
    setFeedback(null);
    const input = {
      legalName: String(formData.get('legalName') ?? '').trim(),
      displayName: String(formData.get('displayName') ?? '').trim(),
      email: String(formData.get('email') ?? '').trim(),
      phone: String(formData.get('phone') ?? '').trim(),
      submittedDetails: String(formData.get('submittedDetails') ?? '').trim(),
      gstin: String(formData.get('gstin') ?? '').trim() || null,
      fssaiNumber: String(formData.get('fssaiNumber') ?? '').trim() || null,
      address: {
        line1: String(formData.get('line1') ?? '').trim(),
        line2: String(formData.get('line2') ?? '').trim() || null,
        city: String(formData.get('city') ?? '').trim(),
        state: String(formData.get('state') ?? '').trim(),
        postalCode: String(formData.get('postalCode') ?? '').trim(),
      },
    };

    try {
      await requestApi<ManufacturerBusiness>(
        business ? '/businesses/current' : '/businesses',
        session.accessToken,
        { method: business ? 'PATCH' : 'POST', body: JSON.stringify(input) },
      );
      setFeedback({
        type: 'success',
        message: business ? 'Business profile updated.' : 'Business profile submitted for review.',
      });
      onSaved();
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="workspace-content">
      {business && (
        <section className="workspace-card mfg-profile-banner">
          <div>
            <p className="eyebrow eyebrow-dark">Verification summary</p>
            <h2>{business.displayName}</h2>
            <p className="mfg-profile-meta">
              {business.legalName ?? 'Manufacturer organization'}
              {business.registeredAddress?.city ? ` · ${business.registeredAddress.city}, ${business.registeredAddress.state}` : ''}
            </p>
          </div>
          <div className="mfg-profile-badges">
            <span className={`business-status status-${business.status}`}>{formatStatusLabel(business.status)}</span>
            {business.gstin && <span className="dl-badge dl-badge-neutral">GSTIN: {business.gstin}</span>}
            {business.fssaiNumber && <span className="dl-badge dl-badge-neutral">FSSAI: {business.fssaiNumber}</span>}
          </div>
        </section>
      )}

      {!editable && business ? (
        <ReadOnlyBusinessOverview business={business} workspaceType="manufacturer" />
      ) : (
        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">{business ? 'Business details' : 'Business onboarding'}</p>
              <h2>{business ? 'Business Profile' : 'Set up your business'}</h2>
            </div>
            {business && <span className={`business-status status-${business.status}`}>{formatStatusLabel(business.status)}</span>}
          </div>

          {business?.status === 'pending_review' && (
            <p className="review-notice mfg-spaced-notice">Your submitted details are awaiting platform review.</p>
          )}
          {!business && (
            <p className="workspace-muted">This creates a real business profile and submits it for review.</p>
          )}

          <form className="workspace-form" onSubmit={handleSubmit}>
            <fieldset disabled={!editable}>
              <div className="mfg-form-section">
                <h3 className="mfg-form-section-title">Organization &amp; compliance</h3>
                <div className="workspace-form-grid">
                  <label className="form-field"><span>Legal business name</span><input name="legalName" defaultValue={business?.legalName} required maxLength={200} /></label>
                  <label className="form-field"><span>Display name</span><input name="displayName" defaultValue={business?.displayName} required maxLength={200} /></label>
                  <label className="form-field"><span>Business email</span><input name="email" type="email" defaultValue={business?.email ?? session.user.email} required maxLength={254} /></label>
                  <label className="form-field"><span>Business phone</span><input name="phone" type="tel" defaultValue={business?.phone ?? session.user.phone ?? ''} required maxLength={32} /></label>
                  <label className="form-field"><span>GSTIN <small>(optional)</small></span><input name="gstin" defaultValue={business?.gstin ?? ''} maxLength={32} /></label>
                  <label className="form-field"><span>FSSAI number <small>(optional)</small></span><input name="fssaiNumber" defaultValue={business?.fssaiNumber ?? ''} maxLength={64} /></label>
                </div>
              </div>

              <div className="mfg-form-section">
                <h3 className="mfg-form-section-title">Registered address &amp; verification notes</h3>
                <div className="workspace-form-grid">
                  <label className="form-field form-field-wide"><span>Registered address</span><input name="line1" defaultValue={business?.registeredAddress?.line1} required maxLength={200} /></label>
                  <label className="form-field"><span>Address line 2 <small>(optional)</small></span><input name="line2" defaultValue={business?.registeredAddress?.line2 ?? ''} maxLength={200} /></label>
                  <label className="form-field"><span>City</span><input name="city" defaultValue={business?.registeredAddress?.city} required maxLength={100} /></label>
                  <label className="form-field"><span>State</span><input name="state" defaultValue={business?.registeredAddress?.state} required maxLength={100} /></label>
                  <label className="form-field"><span>Postal code</span><input name="postalCode" defaultValue={business?.registeredAddress?.postalCode} required maxLength={16} /></label>
                  <label className="form-field form-field-wide"><span>Business details</span><textarea name="submittedDetails" defaultValue={business?.submittedDetails} required maxLength={2000} rows={3} /></label>
                </div>
              </div>
            </fieldset>

            {feedback && (
              <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
                {feedback.message}
              </p>
            )}
            {editable && (
              <div>
                <button className="button button-primary" type="submit" disabled={isSaving}>
                  {isSaving ? 'Saving…' : business ? 'Save business profile' : 'Submit business profile'}
                </button>
              </div>
            )}
          </form>
        </section>
      )}
    </div>
  );
}

function ErrorNotice({ message }: { message: string }) {
  return <p className="form-feedback error" role="alert">{message}</p>;
}

function LoadingNotice() {
  return <p className="workspace-muted" role="status">Loading your business data…</p>;
}
