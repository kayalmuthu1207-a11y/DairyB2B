import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isDemoRepositoryEnabled, requestApi, type AuthSession } from '../lib/api';
import { ReadOnlyBusinessOverview, StaffIdentityBanner, StaffPermissionNotice } from './StaffAccessUI';

export type RetailerAddress = {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
};

export type RetailerBusiness = {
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
  registeredAddress: RetailerAddress;
};

export type RetailerBranch = {
  id: string;
  name: string;
  status: string;
  address: RetailerAddress;
  contactName: string;
  contactPhone: string;
};

export type RetailerCategory = {
  id: string;
  name: string;
  slug: string;
  tracksBatches: boolean;
  tracksExpiry: boolean;
};

export type RetailerProduct = {
  id: string;
  manufacturerId?: string;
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

export type DiscoverManufacturer = {
  id: string;
  type: 'manufacturer' | 'retailer';
  displayName: string;
  status: string;
  city: string;
  state: string;
};

export type RetailerOrder = {
  id: string;
  orderNumber: string;
  manufacturerId?: string;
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

export type RetailerSection =
  | 'Overview'
  | 'Browse Products'
  | 'My Cart'
  | 'My Orders'
  | 'Track Delivery'
  | 'Saved Suppliers'
  | 'Branches'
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

function getProductImagePath(product: Pick<RetailerProduct, 'name' | 'category'>): string | null {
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

function getBasePricePaise(product: RetailerProduct): number {
  if (!product.tiers.length) return 0;
  return [...product.tiers].sort((a, b) => a.minimumQuantity - b.minimumQuantity)[0].unitPricePaise;
}

function getTierForQuantity(product: RetailerProduct | undefined, quantity: number) {
  if (!product?.tiers.length) return undefined;
  return [...product.tiers]
    .sort((a, b) => a.minimumQuantity - b.minimumQuantity)
    .reverse()
    .find((candidate) => quantity >= candidate.minimumQuantity);
}

function orderStatusBadgeClass(status: string): string {
  if (status === 'completed' || status === 'delivered') return 'status-approved';
  if (status === 'rejected' || status === 'failed') return 'status-rejected';
  return 'status-pending_review';
}

/* ==========================================================================
   1. Retailer Overview
   ========================================================================== */
export function RetailerOverviewPanel({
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
  business?: RetailerBusiness;
  businessLoading: boolean;
  needsBusinessSetup: boolean;
  businessError?: string;
  locationCount?: number;
  locationsLoading: boolean;
  locationsError?: string;
  onOpenProfile: () => void;
  onNavigateSection: (section: RetailerSection) => void;
}) {
  const demoEnabled = isDemoRepositoryEnabled();
  const isStaff = session.user.role === 'retailer_staff';

  const discoveryQuery = useQuery({
    queryKey: ['demo-discovery'],
    queryFn: () => requestApi<RetailerProduct[]>('/products/discover', session.accessToken),
    enabled: demoEnabled,
  });

  const cartQuery = useQuery({
    queryKey: ['demo-cart'],
    queryFn: () => requestApi<Array<{ productId: string; quantity: number }>>('/cart', session.accessToken),
    enabled: demoEnabled,
  });

  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<RetailerOrder[]>('/orders', session.accessToken),
    enabled: demoEnabled,
  });

  const products = discoveryQuery.data ?? [];
  const cartItems = cartQuery.data ?? [];
  const cartUnits = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const myOrders = (ordersQuery.data ?? []).filter((order) => order.retailerName === 'Fresh Cart Retail');
  const activeOrders = myOrders.filter((order) => order.status !== 'completed' && order.status !== 'rejected');
  const recentOrders = [...myOrders].reverse().slice(0, 4);

  return (
    <div className="workspace-content">
      <StaffIdentityBanner session={session} workspaceType="retailer" businessName={business?.displayName} />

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
            Create your retailer business profile to begin workspace setup.{' '}
            <button type="button" className="inline-link" onClick={onOpenProfile}>
              Open Business Profile
            </button>
          </div>
        )
      )}

      <div className="workspace-summary-grid">
        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Retail branches</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M3 8.5h14l-1.2-4.5H4.2L3 8.5Z" strokeLinejoin="round" />
                <path d="M4.5 8.5V16h11V8.5M8.5 16v-4h3v4" strokeLinecap="round" strokeLinejoin="round" />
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
          <span>{locationsError ?? (business ? 'Active delivery branches' : 'Complete business setup to begin')}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Product listings</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M4 6.5 10 3l6 3.5v7L10 17l-6-3.5v-7Z" strokeLinejoin="round" />
                <path d="M10 10v7M10 10l6-3.5M10 10 4 6.5" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (discoveryQuery.isLoading ? '…' : products.length) : 'Not available'}</strong>
          <span>{demoEnabled ? 'Published dairy SKUs ready to order' : 'Product catalogue API is not implemented'}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>Cart</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M3 4.5h2l1.8 7.5h7.8l1.4-5H6" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="8" cy="15.5" r="1.2" />
                <circle cx="14" cy="15.5" r="1.2" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (cartQuery.isLoading ? '…' : `${cartItems.length} items`) : 'Not available'}</strong>
          <span>{demoEnabled ? `${cartUnits} total units queued` : 'Inventory and cart APIs are not implemented'}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head">
            <p>My orders</p>
            <span className="mfg-kpi-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                <rect x="4" y="3.5" width="12" height="13" rx="2" />
                <path d="M7 8h6M7 11.5h4" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <strong>{demoEnabled ? (ordersQuery.isLoading ? '…' : myOrders.length) : 'Not available'}</strong>
          <span>{demoEnabled ? `${activeOrders.length} active in fulfilment` : 'Order API is not implemented'}</span>
        </article>
      </div>

      {businessError && <ErrorNotice message={businessError} />}
      {locationsError && <ErrorNotice message={locationsError} />}

      {demoEnabled && (
        <div className="mfg-overview-grid">
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Procurement summary</p>
                <h2>Recent orders</h2>
              </div>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigateSection('My Orders')}>
                All orders
              </button>
            </div>
            {ordersQuery.isLoading && <LoadingNotice />}
            {!ordersQuery.isLoading && recentOrders.length === 0 && (
              <p className="empty-state">No orders placed yet. Browse published dairy products to start.</p>
            )}
            {!ordersQuery.isLoading && recentOrders.length > 0 && (
              <div className="ret-recent-orders">
                {recentOrders.map((order) => (
                  <div className="ret-recent-order-row" key={order.id}>
                    <div>
                      <strong className="tabular-nums">{order.orderNumber}</strong>
                      <span>
                        {order.branchName} · {order.items.length} item{order.items.length === 1 ? '' : 's'} ·{' '}
                        <strong className="tabular-nums">{formatInr(order.totalPaise)}</strong>
                      </span>
                    </div>
                    <span className={`business-status ${orderStatusBadgeClass(order.status)}`}>
                      {formatStatusLabel(order.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Fulfilment breakdown</p>
                <h2>Order status summary</h2>
              </div>
              <button type="button" className="button button-ghost button-sm" onClick={() => onNavigateSection('Track Delivery')}>
                Track delivery
              </button>
            </div>
            {ordersQuery.isLoading && <LoadingNotice />}
            {!ordersQuery.isLoading && myOrders.length === 0 && (
              <p className="empty-state">Order stage counts will appear once your first order is submitted.</p>
            )}
            {!ordersQuery.isLoading && myOrders.length > 0 && (
              <div className="ret-status-summary-grid">
                {[
                  { label: 'Submitted / Accepted', count: myOrders.filter((o) => ['submitted', 'accepted'].includes(o.status)).length },
                  { label: 'Reserved / Processing', count: myOrders.filter((o) => ['reserved', 'processing'].includes(o.status)).length },
                  { label: 'In transit / Dispatched', count: myOrders.filter((o) => o.status === 'dispatched').length },
                  { label: 'Completed', count: myOrders.filter((o) => o.status === 'completed').length },
                ].map((bucket) => (
                  <div className="ret-status-tile" key={bucket.label}>
                    <span>{bucket.label}</span>
                    <strong className="tabular-nums">{bucket.count}</strong>
                  </div>
                ))}
              </div>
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
              ? `Business profile status: ${formatStatusLabel(business.status)}. Wholesale product discovery, cart checkout, and order tracking are active in demo mode.`
              : `Business profile status: ${formatStatusLabel(business.status)}. The supplier catalogue, cart and order records are not available in the current backend.`
            : needsBusinessSetup
              ? 'Use Business Profile to register your organization with the existing DairyLink business API.'
              : businessError ?? 'Your business profile is being loaded.'}
        </p>
        <div className="mfg-quick-actions">
          <button type="button" className="button button-primary" onClick={() => onNavigateSection('Browse Products')}>
            Browse Products
          </button>
          {demoEnabled && (
            <button type="button" className="button button-secondary" onClick={() => onNavigateSection('My Cart')}>
              My Cart ({cartItems.length})
            </button>
          )}
          {demoEnabled && (
            <button type="button" className="button button-secondary" onClick={() => onNavigateSection('My Orders')}>
              Manage Orders
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={() => onNavigateSection('Branches')}>
            Branches
          </button>
          <button type="button" className="button button-ghost" onClick={onOpenProfile}>
            {isStaff ? 'View Business Profile' : 'Business Profile'}
          </button>
        </div>
      </section>
    </div>
  );
}

/* ==========================================================================
   2. Browse Products (Demo + Live Fallback)
   ========================================================================== */
export function RetailerLiveCatalogue({
  categories,
  isLoading,
  error,
}: {
  categories?: RetailerCategory[];
  isLoading: boolean;
  error?: string;
}) {
  return (
    <div className="workspace-content">
      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">Wholesale catalogue</p>
            <h2>Browse dairy products</h2>
          </div>
          <span className="record-count">{categories?.length ?? 0}</span>
        </div>
        {isLoading && <LoadingNotice />}
        {error && <ErrorNotice message={error} />}
        {categories && categories.length > 0 && (
          <div className="category-list">
            {categories.map((category) => (
              <span className="category-chip" key={category.id}>
                {category.name}
              </span>
            ))}
          </div>
        )}
      </section>
      <section className="dependency-panel">
        <span className="dependency-label">Backend dependency</span>
        <h2>Catalogue not connected</h2>
        <p>Published product, cart, and order APIs are not available in the PostgreSQL-backed application yet.</p>
      </section>
    </div>
  );
}

export function RetailerBrowsePanel({
  session,
  onOpenCart,
}: {
  session: AuthSession;
  onOpenCart: () => void;
}) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc' | 'moq_asc' | 'name_asc'>('default');

  const productsQuery = useQuery({
    queryKey: ['demo-discovery'],
    queryFn: () => requestApi<RetailerProduct[]>('/products/discover', session.accessToken),
  });

  const manufacturersQuery = useQuery({
    queryKey: ['demo-manufacturers'],
    queryFn: () => requestApi<DiscoverManufacturer[]>('/manufacturers/discover', session.accessToken),
  });

  const cartQuery = useQuery({
    queryKey: ['demo-cart'],
    queryFn: () => requestApi<Array<{ productId: string; quantity: number }>>('/cart', session.accessToken),
  });

  async function addToCart(product: RetailerProduct) {
    setFeedback(null);
    try {
      const items = [...(cartQuery.data ?? [])];
      const existing = items.find((item) => item.productId === product.id);
      if (existing) existing.quantity += product.moq;
      else items.push({ productId: product.id, quantity: product.moq });
      await requestApi('/cart', session.accessToken, { method: 'PUT', body: JSON.stringify({ items }) });
      setFeedback({ type: 'success', message: `${product.name} added to cart at the MOQ.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-cart'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  const allProducts = productsQuery.data ?? [];
  const manufacturers = manufacturersQuery.data ?? [];
  const primaryManufacturer = manufacturers[0];
  const categories = ['All', ...Array.from(new Set(allProducts.map((p) => p.category)))];
  const cartMap = new Map((cartQuery.data ?? []).map((item) => [item.productId, item.quantity]));

  const filteredProducts = allProducts
    .filter((product) => {
      if (selectedCategory !== 'All' && product.category !== selectedCategory) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        product.name.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.description.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'price_asc') return getBasePricePaise(a) - getBasePricePaise(b);
      if (sortBy === 'price_desc') return getBasePricePaise(b) - getBasePricePaise(a);
      if (sortBy === 'moq_asc') return a.moq - b.moq;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      return 0;
    });

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      <section className="workspace-card ret-supplier-hero">
        <div>
          <p className="eyebrow eyebrow-dark">Manufacturer discovery</p>
          <h2>{primaryManufacturer?.displayName ?? 'Nandini Valley Dairy'}</h2>
          <p className="workspace-muted">
            {primaryManufacturer
              ? `${primaryManufacturer.city}, ${primaryManufacturer.state} · Approved dairy supplier`
              : 'Coimbatore, Tamil Nadu · Fictional approved manufacturer'}
          </p>
        </div>
        <div className="ret-supplier-hero-actions">
          <span className="business-status status-approved">Verified supplier</span>
          <button type="button" className="button button-secondary button-sm" onClick={onOpenCart}>
            View cart ({cartQuery.data?.length ?? 0})
          </button>
        </div>
      </section>

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Wholesale marketplace</p>
            <h2>Published dairy catalogue</h2>
          </div>
          <span className="record-count">{filteredProducts.length}</span>
        </div>

        <div className="ret-browse-controls">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search milk, curd, paneer, or SKU…"
            aria-label="Search published products"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />

          <label className="ret-sort-control">
            <span>Sort</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}>
              <option value="default">Featured</option>
              <option value="price_asc">Price: Low to high</option>
              <option value="price_desc">Price: High to low</option>
              <option value="moq_asc">Lowest MOQ</option>
              <option value="name_asc">Name: A–Z</option>
            </select>
          </label>
        </div>

        <div className="mfg-chip-group ret-category-bar" role="group" aria-label="Filter by dairy category">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`mfg-filter-chip ${selectedCategory === category ? 'active' : ''}`}
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {productsQuery.isLoading && <LoadingNotice />}
        {!productsQuery.isLoading && filteredProducts.length === 0 && (
          <p className="empty-state">No published products match your search or category filter.</p>
        )}

        <div className="ret-product-grid">
          {filteredProducts.map((product) => {
            const imagePath = getProductImagePath(product);
            const sortedTiers = [...product.tiers].sort((a, b) => a.minimumQuantity - b.minimumQuantity);
            const basePrice = sortedTiers[0]?.unitPricePaise ?? 0;
            const manufacturer =
              manufacturers.find((m) => m.id === product.manufacturerId) ?? primaryManufacturer;
            const inCartQty = cartMap.get(product.id) ?? 0;

            return (
              <article className="ret-product-card" key={product.id}>
                <div className="mfg-product-media">
                  {imagePath ? (
                    <img src={imagePath} alt={product.name} loading="lazy" />
                  ) : (
                    <div className="mfg-product-placeholder" aria-hidden="true">
                      {product.category.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="category-chip ret-media-chip">{product.category}</span>
                </div>

                <div className="mfg-product-body">
                  <div className="mfg-product-meta-row">
                    <span className="ret-manufacturer-label">{manufacturer?.displayName ?? 'Nandini Valley Dairy'}</span>
                    <span className="mfg-sku-tag tabular-nums">{product.sku}</span>
                  </div>

                  <h3>{product.name}</h3>
                  {product.description && <p className="mfg-product-desc">{product.description}</p>}

                  <div className="ret-price-highlight">
                    <div>
                      <span className="ret-price-caption">From</span>
                      <strong className="tabular-nums">{formatInr(basePrice)}</strong>
                      <span className="ret-price-unit">/ {product.unit}</span>
                    </div>
                    <span className="dl-badge dl-badge-neutral tabular-nums">MOQ {product.moq}</span>
                  </div>

                  {sortedTiers.length > 0 && (
                    <div className="mfg-tier-box">
                      <span className="mfg-tier-heading">Volume pricing tiers</span>
                      <div className="mfg-tier-list">
                        {sortedTiers.map((tier, idx) => (
                          <span className="mfg-tier-pill tabular-nums" key={`${product.id}-t-${idx}`}>
                            {tier.minimumQuantity}+ units: <strong>{formatInr(tier.unitPricePaise)}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="ret-card-footer">
                    <button type="button" className="button button-primary" onClick={() => addToCart(product)}>
                      Add to cart (+{product.moq})
                    </button>
                    {inCartQty > 0 && (
                      <span className="dl-badge dl-badge-approved tabular-nums">{inCartQty} in cart</span>
                    )}
                  </div>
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
   3. Retailer Cart & Checkout
   ========================================================================== */
export function RetailerCartPanel({
  session,
  onBrowseProducts,
}: {
  session: AuthSession;
  onBrowseProducts: () => void;
}) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [branchId, setBranchId] = useState('branch-a');
  const [paymentMethod, setPaymentMethod] = useState<'prepaid' | 'pay_on_delivery'>('pay_on_delivery');

  const cartQuery = useQuery({
    queryKey: ['demo-cart'],
    queryFn: () => requestApi<Array<{ productId: string; quantity: number }>>('/cart', session.accessToken),
  });
  const productsQuery = useQuery({
    queryKey: ['demo-discovery'],
    queryFn: () => requestApi<RetailerProduct[]>('/products/discover', session.accessToken),
  });
  const branchesQuery = useQuery({
    queryKey: ['demo-branches'],
    queryFn: () => requestApi<RetailerBranch[]>('/branches', session.accessToken),
  });
  const deliveryQuery = useQuery({
    queryKey: ['demo-delivery-settings'],
    queryFn: () => requestApi<{ chargePaise: number; conditionsNote?: string }>('/delivery-settings', session.accessToken),
  });

  const items = (cartQuery.data ?? []).map((cartItem) => {
    const product = productsQuery.data?.find((item) => item.id === cartItem.productId);
    const tier = getTierForQuantity(product, cartItem.quantity);
    return { cartItem, product, unitPricePaise: tier?.unitPricePaise ?? 0 };
  });

  const subtotal = items.reduce((sum, item) => sum + item.cartItem.quantity * item.unitPricePaise, 0);
  const deliveryCharge = deliveryQuery.data?.chargePaise ?? 0;
  const selectedBranch = branchesQuery.data?.find((b) => b.id === branchId) ?? branchesQuery.data?.[0];
  const activeBranchId = selectedBranch?.id ?? branchId;

  async function updateQuantity(productId: string, quantity: number) {
    const itemsToSave = (cartQuery.data ?? [])
      .map((item) => (item.productId === productId ? { ...item, quantity } : item))
      .filter((item) => item.quantity > 0);
    await requestApi('/cart', session.accessToken, { method: 'PUT', body: JSON.stringify({ items: itemsToSave }) });
    await queryClient.invalidateQueries({ queryKey: ['demo-cart'] });
  }

  async function checkout() {
    setFeedback(null);
    try {
      await requestApi('/orders/checkout', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ branchId: activeBranchId, paymentMethod }),
      });
      setFeedback({ type: 'success', message: 'Order created and submitted to the manufacturer.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-cart'] });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {!items.length ? (
        <section className="workspace-card">
          <p className="eyebrow eyebrow-dark">Shopping cart</p>
          <h2>Review and checkout</h2>
          <p className="empty-state">Your cart is empty. Add a published product first.</p>
          <div className="ret-empty-actions">
            <button type="button" className="button button-primary" onClick={onBrowseProducts}>
              Browse published products
            </button>
          </div>
        </section>
      ) : (
        <div className="ret-cart-layout">
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Shopping cart</p>
                <h2>Order items</h2>
              </div>
              <span className="record-count">{items.length}</span>
            </div>

            <div className="ret-cart-list">
              {items.map(({ cartItem, product, unitPricePaise }) => {
                const imagePath = product ? getProductImagePath(product) : null;
                const moq = product?.moq ?? 1;
                const lineTotalPaise = cartItem.quantity * unitPricePaise;
                const nextTier = product?.tiers
                  .slice()
                  .sort((a, b) => a.minimumQuantity - b.minimumQuantity)
                  .find((t) => t.minimumQuantity > cartItem.quantity);

                return (
                  <article className="ret-cart-item" key={cartItem.productId}>
                    <div className="ret-cart-thumb">
                      {imagePath ? (
                        <img src={imagePath} alt={product?.name ?? 'Product'} />
                      ) : (
                        <span>{(product?.name ?? 'DL').slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>

                    <div className="ret-cart-info">
                      <div className="ret-cart-title-row">
                        <strong>{product?.name ?? cartItem.productId}</strong>
                        {product && <span className="mfg-sku-tag tabular-nums">{product.sku}</span>}
                      </div>
                      <p className="ret-cart-meta tabular-nums">
                        {formatInr(unitPricePaise)} per {product?.unit ?? 'unit'} · MOQ {moq}
                      </p>
                      {nextTier && (
                        <p className="ret-tier-nudge tabular-nums">
                          Order {nextTier.minimumQuantity}+ units for {formatInr(nextTier.unitPricePaise)}/unit
                        </p>
                      )}
                    </div>

                    <div className="ret-cart-controls">
                      <div className="ret-qty-stepper">
                        <button
                          type="button"
                          className="ret-qty-btn"
                          aria-label={`Decrease quantity for ${product?.name ?? 'product'}`}
                          disabled={cartItem.quantity <= moq}
                          onClick={() => updateQuantity(cartItem.productId, Math.max(moq, cartItem.quantity - 1))}
                        >
                          −
                        </button>
                        <input
                          aria-label={`Quantity for ${product?.name ?? 'product'}`}
                          className="cart-quantity"
                          type="number"
                          min={moq}
                          value={cartItem.quantity}
                          onChange={(event) => {
                            const parsed = Number(event.target.value);
                            if (Number.isFinite(parsed) && parsed >= 1) {
                              void updateQuantity(cartItem.productId, parsed);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="ret-qty-btn"
                          aria-label={`Increase quantity for ${product?.name ?? 'product'}`}
                          onClick={() => updateQuantity(cartItem.productId, cartItem.quantity + 1)}
                        >
                          +
                        </button>
                      </div>

                      <strong className="ret-cart-line-total tabular-nums">{formatInr(lineTotalPaise)}</strong>

                      <button
                        type="button"
                        className="ret-remove-btn"
                        onClick={() => updateQuantity(cartItem.productId, 0)}
                      >
                        Remove
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <aside className="workspace-card ret-checkout-summary">
            <p className="eyebrow eyebrow-dark">Checkout summary</p>
            <h2>Branch &amp; payment</h2>

            <div className="ret-checkout-fields">
              <label className="form-field">
                <span>Receiving branch</span>
                <select value={activeBranchId} onChange={(event) => setBranchId(event.target.value)}>
                  {branchesQuery.data?.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>

              {selectedBranch?.address && (
                <div className="ret-branch-preview">
                  <strong>{selectedBranch.name}</strong>
                  <span>
                    {selectedBranch.address.line1}, {selectedBranch.address.city}, {selectedBranch.address.state}{' '}
                    {selectedBranch.address.postalCode}
                  </span>
                </div>
              )}

              <label className="form-field">
                <span>Payment method</span>
                <select
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value as 'prepaid' | 'pay_on_delivery')}
                >
                  <option value="pay_on_delivery">Pay on delivery (simulated)</option>
                  <option value="prepaid">Prepaid (simulated)</option>
                </select>
              </label>
            </div>

            {deliveryQuery.data?.conditionsNote && (
              <p className="auth-inline-note">{deliveryQuery.data.conditionsNote}</p>
            )}

            <div className="order-total">
              <span>
                Products <strong>{formatInr(subtotal)}</strong>
              </span>
              <span>
                Delivery <strong>{formatInr(deliveryCharge)}</strong>
              </span>
              <span className="order-total-final">
                Total <strong>{formatInr(subtotal + deliveryCharge)}</strong>
              </span>
            </div>

            <button type="button" className="button button-primary button-large registration-submit" onClick={checkout}>
              Place demo order
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   4 & 5. Retailer Orders & Track Delivery
   ========================================================================== */
export function RetailerOrdersPanel({
  session,
  mode = 'orders',
}: {
  session: AuthSession;
  mode?: 'orders' | 'tracking';
}) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<RetailerOrder[]>('/orders', session.accessToken),
  });

  const myOrders = ordersQuery.data?.filter((order) => order.retailerName === 'Fresh Cart Retail') ?? [];

  async function recordPayment(order: RetailerOrder) {
    setFeedback(null);
    try {
      await requestApi(`/payments/${order.id}/simulate`, session.accessToken, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Simulated prepaid payment recorded.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    }
  }

  const filteredOrders = [...myOrders]
    .reverse()
    .filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.branchName.toLowerCase().includes(q) ||
        order.manufacturerName.toLowerCase().includes(q) ||
        (order.trackingReference?.toLowerCase().includes(q) ?? false) ||
        order.items.some((item) => item.productName.toLowerCase().includes(q))
      );
    });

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
            <p className="eyebrow eyebrow-dark">{mode === 'tracking' ? 'Fulfilment & logistics' : 'Order history'}</p>
            <h2>{mode === 'tracking' ? 'Track active deliveries' : 'Retailer orders'}</h2>
          </div>
          <span className="record-count">{filteredOrders.length}</span>
        </div>

        <div className="mfg-filter-bar">
          <input
            type="search"
            className="mfg-search-input"
            placeholder={
              mode === 'tracking'
                ? 'Search by order #, tracking reference, or branch…'
                : 'Search by order #, product, branch, or supplier…'
            }
            aria-label="Search retailer orders"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          <div className="mfg-chip-group" role="group" aria-label="Filter orders by status">
            {[
              { key: 'all', label: 'All' },
              { key: 'submitted', label: 'Submitted' },
              { key: 'accepted', label: 'Accepted' },
              { key: 'reserved', label: 'Reserved' },
              { key: 'processing', label: 'Processing' },
              { key: 'dispatched', label: 'Dispatched' },
              { key: 'completed', label: 'Completed' },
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
        </div>

        {ordersQuery.isLoading && <LoadingNotice />}
        {!ordersQuery.isLoading && filteredOrders.length === 0 && (
          <p className="empty-state">
            {myOrders.length === 0 ? 'No retailer orders yet.' : 'No orders match this search or status filter.'}
          </p>
        )}

        <div className="mfg-order-stack">
          {filteredOrders.map((order) => {
            const stages = [
              { label: 'Submitted', reached: true },
              {
                label: 'Accepted & Reserved',
                reached: ['accepted', 'reserved', 'processing', 'dispatched', 'completed'].includes(order.status),
              },
              {
                label: 'Dispatched',
                reached: ['dispatched', 'completed'].includes(order.status),
              },
              {
                label: 'In transit',
                reached: ['in_transit', 'delivered'].includes(order.deliveryStatus) || order.status === 'completed',
              },
              {
                label: 'Delivered',
                reached: order.deliveryStatus === 'delivered' || order.status === 'completed',
              },
            ];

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
                        <span className="mfg-sku-tag tabular-nums">Ref: {order.trackingReference}</span>
                      )}
                    </div>
                    <p className="mfg-order-customer">
                      {order.manufacturerName} · <span>Deliver to {order.branchName}</span>
                      {order.productionUnitName && <> · From <span>{order.productionUnitName}</span></>}
                    </p>
                  </div>

                  <div className="mfg-order-total-box">
                    <span>Order total</span>
                    <strong className="tabular-nums">{formatInr(order.totalPaise)}</strong>
                  </div>
                </div>

                {mode === 'tracking' && (
                  <div className="ret-tracking-stepper" aria-label="Order delivery milestones">
                    {order.status === 'rejected' ? (
                      <span className="business-status status-rejected">Order rejected by manufacturer</span>
                    ) : order.deliveryStatus === 'failed' ? (
                      <span className="business-status status-rejected">Delivery marked failed</span>
                    ) : (
                      stages.map((stage) => (
                        <div className={`mfg-delivery-step ${stage.reached ? 'done' : ''}`} key={stage.label}>
                          <span className="mfg-delivery-dot" aria-hidden="true" />
                          <span>{stage.label}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                <div className="mfg-order-items">
                  {order.items.map((item, idx) => (
                    <div className="mfg-order-item-row" key={`${order.id}-item-${idx}`}>
                      <div>
                        <strong>{item.productName}</strong>
                        <span>{item.sku}</span>
                      </div>
                      <span className="tabular-nums">
                        {item.quantity} × {formatInr(item.unitPricePaise)} = <strong>{formatInr(item.lineTotalPaise)}</strong>
                      </span>
                    </div>
                  ))}
                  <div className="ret-order-breakdown tabular-nums">
                    <span>Subtotal: {formatInr(order.subtotalPaise)}</span>
                    <span>Delivery: {formatInr(order.deliveryChargePaise)}</span>
                  </div>
                </div>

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
                    <span>
                      <small>Tracking reference</small>
                      {order.trackingReference ?? 'Pending dispatch'}
                    </span>
                  </div>

                  {order.paymentMethod === 'prepaid' && order.paymentStatus === 'awaiting_payment' && (
                    <button type="button" className="button button-primary button-sm" onClick={() => recordPayment(order)}>
                      Record simulated payment
                    </button>
                  )}
                </div>

                <div className="ret-timeline-wrap">
                  <p className="ret-timeline-heading">Order &amp; delivery events</p>
                  <ol className="ret-timeline">
                    {order.history.map((event, index) => (
                      <li key={`${event.at}-${index}`}>
                        <span className="ret-timeline-dot" aria-hidden="true" />
                        <div>
                          <strong>{event.label}</strong>
                          <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
                        </div>
                      </li>
                    ))}
                  </ol>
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
   6. Saved Suppliers
   ========================================================================== */
export function RetailerSavedSuppliersPanel({
  session,
  onBrowseProducts,
}: {
  session: AuthSession;
  onBrowseProducts: () => void;
}) {
  const demoEnabled = isDemoRepositoryEnabled();

  const manufacturersQuery = useQuery({
    queryKey: ['demo-manufacturers'],
    queryFn: () => requestApi<DiscoverManufacturer[]>('/manufacturers/discover', session.accessToken),
    enabled: demoEnabled,
  });

  const suppliers = manufacturersQuery.data ?? [];

  if (!demoEnabled) {
    return (
      <div className="workspace-content">
        <section className="dependency-panel">
          <span className="dependency-label">Backend dependency</span>
          <h2>Saved Suppliers is not connected yet</h2>
          <p>
            The current API and database do not provide published products, cart operations, orders, saved suppliers,
            or delivery tracking. No sample catalogue or orders are shown.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="workspace-content">
      <div className="dl-notice dl-notice-sage">
        Showing approved suppliers from the discovery directory. Dedicated saved-supplier bookmarking will appear once the saved-suppliers API endpoint is added.
      </div>

      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">Verified directory</p>
            <h2>Approved dairy suppliers</h2>
          </div>
          <span className="record-count">{suppliers.length}</span>
        </div>

        {manufacturersQuery.isLoading && <LoadingNotice />}
        {manufacturersQuery.isError && <ErrorNotice message={formatError(manufacturersQuery.error)} />}
        {!manufacturersQuery.isLoading && !manufacturersQuery.isError && suppliers.length === 0 && (
          <p className="empty-state">No approved suppliers available yet.</p>
        )}

        {suppliers.length > 0 && (
          <div className="mfg-unit-grid">
            {suppliers.map((supplier) => (
              <article className="mfg-unit-card" key={supplier.id}>
                <div className="mfg-unit-card-top">
                  <span className="mfg-kpi-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className={`business-status status-${supplier.status}`}>{formatStatusLabel(supplier.status)}</span>
                </div>
                <h3>{supplier.displayName}</h3>
                <p className="mfg-unit-address">
                  {supplier.city}, {supplier.state}
                </p>
                <div className="ret-supplier-card-footer">
                  <button type="button" className="button button-primary button-sm" onClick={onBrowseProducts}>
                    Browse catalogue
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ==========================================================================
   7. Retail Branches
   ========================================================================== */
export function RetailerBranchesPanel({
  session,
  locations,
  isLoading,
  error,
  onCreated,
}: {
  session: AuthSession;
  locations?: RetailerBranch[];
  isLoading: boolean;
  error?: string;
  onCreated: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const isDemo = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'retailer_owner';
  const canManage = isOwner && !isDemo;
  const liveMode = !isDemoRepositoryEnabled();

  async function toggleStatus(branch: RetailerBranch) {
    setTogglingId(branch.id);
    setFeedback(null);
    try {
      await requestApi(`/branches/${branch.id}`, session.accessToken, {
        method: 'PATCH',
        body: JSON.stringify({ status: branch.status === 'active' ? 'inactive' : 'active' }),
      });
      setFeedback({ type: 'success', message: `${branch.name} updated.` });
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
      await requestApi<RetailerBranch>('/branches', session.accessToken, {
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
      setFeedback({ type: 'success', message: 'The retail branch was added.' });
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
            <h2>Retail branches</h2>
          </div>
          <div className="mfg-profile-badges">
            {!isOwner && <span className="dl-badge dl-badge-neutral">Read-only access</span>}
            <span className="record-count">{locations?.length ?? 0}</span>
          </div>
        </div>

        {isLoading && <LoadingNotice />}
        {error && <ErrorNotice message={error} />}
        {!isLoading && !error && locations?.length === 0 && (
          <p className="empty-state">No retail branches have been added to this business yet.</p>
        )}

        {locations && locations.length > 0 && (
          <div className="mfg-unit-grid">
            {locations.map((location) => (
              <article className="mfg-unit-card" key={location.id}>
                <div className="mfg-unit-card-top">
                  <span className="mfg-kpi-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M3 8.5h14l-1.2-4.5H4.2L3 8.5Z" strokeLinejoin="round" />
                      <path d="M4.5 8.5V16h11V8.5M8.5 16v-4h3v4" strokeLinecap="round" strokeLinejoin="round" />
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
          <h2>New retail branch</h2>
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
                {isSaving ? 'Adding…' : 'Add retail branch'}
              </button>
            </div>
          </form>
        </section>
      ) : isDemo ? (
        <div className="review-notice">
          Read-only demo: Adding or modifying retail branches is disabled.
        </div>
      ) : (
        <StaffPermissionNotice
          title="Branch management restricted"
          message="Only a business owner can add or configure retail branches. You can view existing assigned branches above."
        />
      )}
    </div>
  );
}

/* ==========================================================================
   8. Retailer Business Profile
   ========================================================================== */
export function RetailerProfilePanel({
  session,
  business,
  onSaved,
}: {
  session: AuthSession;
  business?: RetailerBusiness;
  onSaved: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const isDemo = Boolean(session.user.isDemo);
  const editable = session.user.role === 'retailer_owner' && !isDemo;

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
      await requestApi<RetailerBusiness>(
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
              {business.legalName ?? 'Retailer organization'}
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
        <ReadOnlyBusinessOverview business={business} workspaceType="retailer" />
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
