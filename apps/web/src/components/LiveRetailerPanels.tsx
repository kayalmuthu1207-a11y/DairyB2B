import { useEffect, useState, type FormEvent } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { createIdempotencyKey, type AuthSession } from '../lib/api';
import {
  badgeClassForStatus,
  formatEnumLabel,
  formatInrPaise,
  liveApi,
  type LiveDiscoveryProduct,
  type LiveDiscoveryVariant,
  type LiveInvoice,
  type LiveOrder,
} from '../lib/marketplace-api';
import { LiveInvoiceModal } from './SharedWorkspacePanels';
import { StaffIdentityBanner, StaffPermissionNotice } from './StaffAccessUI';

type Feedback = { type: 'error' | 'success'; message: string };
type LocationItem = { id: string; name: string; status: string };

function errMsg(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function getFallbackProductImage(name: string, categoryName: string): string | null {
  const haystack = `${categoryName} ${name}`.toLowerCase();
  if (haystack.includes('buttermilk')) return '/assets/products/milko-buttermilk.svg';
  if (haystack.includes('paneer')) return '/assets/products/milko-malai-paneer.jpg';
  if (haystack.includes('curd') || haystack.includes('yoghurt') || haystack.includes('yogurt')) return '/assets/products/freshfields-curd.jpg';
  if (haystack.includes('cheese')) return '/assets/products/freshfields-cheese.jpg';
  if (haystack.includes('ghee')) return '/assets/products/puredairy-cow-ghee.jpg';
  if (haystack.includes('butter')) return '/assets/products/puredairy-table-butter.jpg';
  if (haystack.includes('milk')) return '/assets/products/milko-toned-milk.jpg';
  return null;
}

function getBaseVariantPrice(variant: LiveDiscoveryVariant | undefined): number {
  if (!variant?.priceTiers.length) return 0;
  return [...variant.priceTiers].sort((a, b) => a.minQuantity - b.minQuantity)[0].unitPricePaise;
}

/* ==========================================================================
   1. Live Retailer Overview Dashboard
   ========================================================================== */
export function LiveRetailerOverviewPanel({
  session,
  business,
  businessLoading,
  needsBusinessSetup,
  businessError,
  locationCount,
  locationsLoading,
  locationsError,
  branches = [],
  onOpenProfile,
  onNavigate,
}: {
  session: AuthSession;
  business?: { displayName: string; status: string };
  businessLoading: boolean;
  needsBusinessSetup: boolean;
  businessError?: string;
  locationCount?: number;
  locationsLoading: boolean;
  locationsError?: string;
  branches?: LocationItem[];
  onOpenProfile: () => void;
  onNavigate: (section: string) => void;
}) {
  const isStaff = session.user.role === 'retailer_staff';
  const isApproved = business?.status === 'approved';
  const [selectedBranchId, setSelectedBranchId] = useState('');

  const dashQuery = useQuery({
    queryKey: ['live-ret-dashboard', session.user.businessId, selectedBranchId],
    queryFn: () => liveApi.getRetailerDashboard(session.accessToken, selectedBranchId || undefined),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const cartQuery = useQuery({
    queryKey: ['live-cart'],
    queryFn: () => liveApi.getCart(session.accessToken),
    enabled: isApproved,
    retry: false,
  });

  const unreadQuery = useQuery({
    queryKey: ['live-notifications-unread'],
    queryFn: () => liveApi.getUnreadNotificationCount(session.accessToken),
    retry: false,
  });

  const dash = dashQuery.data;
  const cartItems = cartQuery.data?.items ?? [];
  const cartUnits = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="workspace-content">
      <StaffIdentityBanner session={session} workspaceType="retailer" businessName={business?.displayName} />

      {business?.status === 'pending_review' && (
        <div className="review-notice">
          Your retailer business is awaiting administrator approval. Marketplace discovery and ordering unlock once approved.
        </div>
      )}
      {business?.status === 'rejected' && (
        <div className="form-feedback error">
          Your business verification was rejected. Update your Business Profile and Compliance records for re-review.
        </div>
      )}
      {business?.status === 'suspended' && (
        <div className="form-feedback error">
          Your business is currently suspended. Ordering is restricted until reactivated by a platform administrator.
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
          <div className="mfg-kpi-head"><p>Retail branches</p></div>
          <strong>
            {businessLoading || locationsLoading ? '…' : locationsError ? 'Error' : needsBusinessSetup ? '—' : (locationCount ?? 0)}
          </strong>
          <span>{locationsError ?? (business ? 'Assigned receiving branches' : 'Complete business setup')}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Active cart</p></div>
          <strong>{!isApproved ? 'Locked' : cartQuery.isLoading ? '…' : `${cartItems.length} items`}</strong>
          <span>{isApproved ? `${cartUnits} total units queued` : 'Requires approved retailer account'}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Total orders</p></div>
          <strong>{dashQuery.isLoading ? '…' : dashQuery.isError ? 'Unavailable' : (dash?.totalOrders ?? 0)}</strong>
          <span>{dash ? `${dash.activeOrdersCount} active in fulfilment` : 'Order history'}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Completed spend</p></div>
          <strong>{dashQuery.isLoading ? '…' : dashQuery.isError ? 'Unavailable' : formatInrPaise(dash?.completedSpendPaise ?? 0)}</strong>
          <span>{unreadQuery.data ? `${unreadQuery.data.unreadCount} unread notifications` : 'Delivered wholesale volume'}</span>
        </article>
      </div>

      {businessError && <p className="form-feedback error" role="alert">{businessError}</p>}
      {locationsError && <p className="form-feedback error" role="alert">{locationsError}</p>}
      {dashQuery.isError && <p className="form-feedback error" role="alert">{errMsg(dashQuery.error)}</p>}

      <div className="mfg-overview-grid">
        <section className="workspace-card">
          <div className="workspace-card-heading mfg-toolbar-wrap">
            <div>
              <p className="eyebrow eyebrow-dark">Procurement summary</p>
              <h2>Recent orders</h2>
            </div>
            <div className="mfg-quick-actions">
              {branches.length > 0 && (
                <label className="ret-sort-control">
                  <span>Branch</span>
                  <select
                    aria-label="Filter dashboard by branch"
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                  >
                    <option value="">All branches</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigate('My Orders')}>
                All orders
              </button>
            </div>
          </div>
          {dashQuery.isLoading && <div className="dl-notice">Loading orders…</div>}
          {!dashQuery.isLoading && (!dash || dash.recentOrders.length === 0) && (
            <p className="empty-state">No orders placed yet. Browse verified suppliers to place your first order.</p>
          )}
          {dash && dash.recentOrders.length > 0 && (
            <div className="ret-recent-orders">
              {dash.recentOrders.slice(0, 5).map((o) => (
                <div className="ret-recent-order-row" key={o.id}>
                  <div>
                    <strong className="tabular-nums">{o.orderNumber}</strong>
                    <span>
                      {o.manufacturerBusiness.displayName} · {o.retailerBranch.name} ·{' '}
                      <strong className="tabular-nums">{formatInrPaise(o.totalPaise)}</strong>
                    </span>
                  </div>
                  <span className={`business-status ${badgeClassForStatus(o.status)}`}>{formatEnumLabel(o.status)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Quick actions</p>
              <h2>Procurement shortcuts</h2>
            </div>
          </div>
          <div className="mfg-quick-actions">
            <button type="button" className="button button-primary" onClick={() => onNavigate('Browse Products')}>
              Browse dairy catalogue
            </button>
            <button type="button" className="button button-secondary" onClick={() => onNavigate('My Cart')}>
              Review cart ({cartItems.length})
            </button>
            <button type="button" className="button button-secondary" onClick={() => onNavigate('Track Delivery')}>
              Track deliveries
            </button>
            <button type="button" className="button button-ghost" onClick={() => onNavigate('Compliance')}>
              Compliance
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ==========================================================================
   2. Live Retailer Browse Products Panel
   ========================================================================== */
export function LiveRetailerBrowsePanel({
  session,
  onOpenCart,
  initialManufacturerId = '',
  isApproved = true,
}: {
  session: AuthSession;
  onOpenCart: () => void;
  initialManufacturerId?: string;
  isApproved?: boolean;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [manufacturerId, setManufacturerId] = useState(initialManufacturerId);
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc' | 'moq_asc' | 'name_asc'>('default');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [addingVariantId, setAddingVariantId] = useState<string | null>(null);

  useEffect(() => {
    if (initialManufacturerId) {
      setManufacturerId(initialManufacturerId);
    }
  }, [initialManufacturerId]);

  const productsQuery = useQuery({
    queryKey: ['live-discovery-products', categoryId, manufacturerId, searchQuery],
    queryFn: () =>
      liveApi.discoverProducts(session.accessToken, {
        q: searchQuery || undefined,
        categoryId: categoryId || undefined,
        manufacturerId: manufacturerId || undefined,
      }),
    enabled: isApproved,
    retry: false,
  });

  const manufacturersQuery = useQuery({
    queryKey: ['live-discovery-manufacturers'],
    queryFn: () => liveApi.discoverManufacturers(session.accessToken),
    enabled: isApproved,
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ['product-categories'],
    queryFn: () => liveApi.listCategories(session.accessToken),
    retry: false,
  });

  const cartQuery = useQuery({
    queryKey: ['live-cart'],
    queryFn: () => liveApi.getCart(session.accessToken),
    enabled: isApproved,
    retry: false,
  });

  async function addVariantToCart(product: LiveDiscoveryProduct, variant: LiveDiscoveryVariant) {
    setAddingVariantId(variant.id);
    setFeedback(null);
    try {
      const currentCart = cartQuery.data;
      const existingItems = currentCart?.items ?? [];

      if (
        currentCart?.manufacturerBusinessId &&
        currentCart.manufacturerBusinessId !== product.businessId &&
        existingItems.length > 0
      ) {
        setFeedback({
          type: 'error',
          message: `Your cart currently holds items from ${currentCart.manufacturerBusiness?.displayName ?? 'another supplier'}. Clear or check out that cart first.`,
        });
        return;
      }

      const itemsMap = new Map(existingItems.map((i) => [i.variantId, i.quantity]));
      const step = variant.quantityIncrement ?? variant.moq;
      const prevQty = itemsMap.get(variant.id) ?? 0;
      const nextQty = prevQty === 0 ? variant.moq : prevQty + step;
      itemsMap.set(variant.id, nextQty);

      await liveApi.replaceCart(session.accessToken, {
        manufacturerBusinessId: product.businessId,
        retailerBranchId: currentCart?.retailerBranchId ?? null,
        items: Array.from(itemsMap.entries()).map(([variantId, quantity]) => ({ variantId, quantity })),
      });
      setFeedback({ type: 'success', message: `${product.name} (${variant.displayName}) updated in cart (${nextQty} ${variant.saleUnit}).` });
      await queryClient.invalidateQueries({ queryKey: ['live-cart'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setAddingVariantId(null);
    }
  }

  const allProducts = [...(productsQuery.data ?? [])].sort((a, b) => {
    const varA = a.variants.find((v) => v.id === selectedVariants[a.id]) ?? a.variants[0];
    const varB = b.variants.find((v) => v.id === selectedVariants[b.id]) ?? b.variants[0];
    if (sortBy === 'price_asc') return getBaseVariantPrice(varA) - getBaseVariantPrice(varB);
    if (sortBy === 'price_desc') return getBaseVariantPrice(varB) - getBaseVariantPrice(varA);
    if (sortBy === 'moq_asc') return (varA?.moq ?? 0) - (varB?.moq ?? 0);
    if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
    return 0;
  });

  const cartItemCount = cartQuery.data?.items.length ?? 0;
  const cartQtyMap = new Map((cartQuery.data?.items ?? []).map((i) => [i.variantId, i.quantity]));

  return (
    <div className="workspace-content">
      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Browsing wholesale products is enabled, and cart additions are disabled.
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
            <p className="eyebrow eyebrow-dark">Wholesale marketplace</p>
            <h2>Published dairy catalogue</h2>
          </div>
          <button type="button" className="button button-secondary button-sm" onClick={onOpenCart}>
            View cart ({cartItemCount})
          </button>
        </div>

        <div className="ret-browse-controls">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search milk, curd, brand, or SKU…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <label className="ret-sort-control">
            <span>Supplier</span>
            <select value={manufacturerId} onChange={(e) => setManufacturerId(e.target.value)}>
              <option value="">All suppliers</option>
              {(manufacturersQuery.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.displayName}</option>
              ))}
            </select>
          </label>
          <label className="ret-sort-control">
            <span>Sort</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
              <option value="default">Featured</option>
              <option value="price_asc">Price: Low to high</option>
              <option value="price_desc">Price: High to low</option>
              <option value="moq_asc">Lowest MOQ</option>
              <option value="name_asc">Name: A–Z</option>
            </select>
          </label>
        </div>

        <div className="mfg-chip-group ret-category-bar">
          <button
            type="button"
            className={`mfg-filter-chip ${categoryId === '' ? 'active' : ''}`}
            onClick={() => setCategoryId('')}
          >
            All categories
          </button>
          {(categoriesQuery.data ?? []).map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`mfg-filter-chip ${categoryId === cat.id ? 'active' : ''}`}
              onClick={() => setCategoryId(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {productsQuery.isLoading && <div className="dl-notice">Loading verified supplier catalogue…</div>}
        {productsQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>{errMsg(productsQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void productsQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {manufacturersQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>Could not load supplier filter list: {errMsg(manufacturersQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void manufacturersQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {cartQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>Could not load active cart: {errMsg(cartQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void cartQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {categoriesQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>Could not load categories: {errMsg(categoriesQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void categoriesQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!productsQuery.isLoading && !productsQuery.isError && allProducts.length === 0 && (
          <p className="empty-state">No published dairy products match these filters.</p>
        )}

        <div className="ret-product-grid mfg-spaced-notice">
          {allProducts.map((product) => {
            const activeVariant =
              product.variants.find((v) => v.id === selectedVariants[product.id]) ?? product.variants[0];
            if (!activeVariant) return null;

            const imgSrc =
              activeVariant.imageUrl ??
              product.imageUrl ??
              getFallbackProductImage(product.name, product.category.name);
            const basePrice = getBaseVariantPrice(activeVariant);
            const inCartQty = cartQtyMap.get(activeVariant.id) ?? 0;

            return (
              <article className="ret-product-card" key={product.id}>
                <div className="mfg-product-media">
                  {imgSrc ? (
                    <img src={imgSrc} alt={product.name} loading="lazy" />
                  ) : (
                    <div className="mfg-product-placeholder" aria-hidden="true"><span>{product.category.name}</span></div>
                  )}
                  <span className="dl-badge dl-badge-neutral">{product.category.name}</span>
                </div>

                <div className="mfg-product-body">
                  <div className="ret-manufacturer-label">
                    {product.manufacturer.displayName}
                    {product.manufacturer.complianceSummary.hasVerifiedFssai ? ' · FSSAI verified' : ''}
                  </div>
                  <h3>{product.name}</h3>
                  <p className="mfg-product-desc">{product.description}</p>

                  {product.variants.length > 1 && (
                    <label className="form-field">
                      <span>Pack / variant</span>
                      <select
                        value={activeVariant.id}
                        onChange={(e) => setSelectedVariants((prev) => ({ ...prev, [product.id]: e.target.value }))}
                      >
                        {product.variants.map((v) => (
                          <option key={v.id} value={v.id}>{v.displayName} ({v.sku})</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="mfg-product-meta-row">
                    <span className="mfg-sku-tag">{activeVariant.sku}</span>
                    <span className="tabular-nums">
                      MOQ {activeVariant.moq}{activeVariant.quantityIncrement ? ` (+${activeVariant.quantityIncrement})` : ''}
                    </span>
                  </div>

                  <div className="ret-price-highlight">
                    <strong className="tabular-nums">{formatInrPaise(basePrice)}</strong>
                    <span className="ret-price-unit">/ {activeVariant.saleUnit}</span>
                  </div>

                  <div className="mfg-tier-list">
                    {activeVariant.priceTiers.map((t) => (
                      <span className="mfg-tier-pill tabular-nums" key={t.id}>
                        {t.minQuantity}+ @ {formatInrPaise(t.unitPricePaise)}
                      </span>
                    ))}
                  </div>

                  <p className="workspace-muted tabular-nums">
                    {!activeVariant.isAvailableAtAnyUnit
                      ? 'Unavailable: no active manufacturer production unit supplies this variant.'
                      : activeVariant.availableStock > 0
                        ? `Stock: ${activeVariant.availableStock} avail${activeVariant.earliestExpiryDate ? ` · FEFO exp ${activeVariant.earliestExpiryDate}` : ''}`
                        : 'Stock: 0 units available right now'}
                  </p>

                  <div className="ret-card-footer">
                    <button
                      type="button"
                      className="button button-primary button-sm"
                      disabled={isDemoUser || addingVariantId === activeVariant.id || !activeVariant.isAvailableAtAnyUnit}
                      onClick={() => void addVariantToCart(product, activeVariant)}
                    >
                      {isDemoUser
                        ? 'Read-only demo'
                        : addingVariantId === activeVariant.id
                          ? 'Updating…'
                          : !activeVariant.isAvailableAtAnyUnit
                            ? 'Unavailable at active units'
                            : inCartQty > 0
                              ? `Add +${activeVariant.quantityIncrement ?? activeVariant.moq} (${inCartQty} in cart)`
                              : `Add MOQ (${activeVariant.moq})`}
                    </button>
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
   3. Live Retailer Suppliers Discovery Panel
   ========================================================================== */
export function LiveRetailerSuppliersPanel({
  session,
  onBrowseSupplier,
  isApproved = true,
}: {
  session: AuthSession;
  onBrowseSupplier: (manufacturerId: string) => void;
  isApproved?: boolean;
}) {
  const [cityFilter, setCityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailSupplierId, setDetailSupplierId] = useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ['live-discovery-manufacturers', searchQuery, cityFilter],
    queryFn: () =>
      liveApi.discoverManufacturers(session.accessToken, {
        q: searchQuery || undefined,
        city: cityFilter || undefined,
      }),
    enabled: isApproved,
    retry: false,
  });

  const supplierDetailQuery = useQuery({
    queryKey: ['live-discovery-manufacturer', detailSupplierId],
    queryFn: () => liveApi.discoverManufacturerById(session.accessToken, detailSupplierId!),
    enabled: isApproved && Boolean(detailSupplierId),
    retry: false,
  });

  const suppliers = suppliersQuery.data ?? [];
  const detailData = supplierDetailQuery.data;

  return (
    <div className="workspace-content">
      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Verified manufacturers</p>
            <h2>Approved dairy suppliers ({suppliers.length})</h2>
          </div>
        </div>

        <div className="ret-browse-controls">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search supplier name…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Filter by city…"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
          />
        </div>

        {suppliersQuery.isLoading && <div className="dl-notice">Loading approved dairy manufacturers…</div>}
        {suppliersQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>{errMsg(suppliersQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void suppliersQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!suppliersQuery.isLoading && !suppliersQuery.isError && suppliers.length === 0 && (
          <p className="empty-state">No approved manufacturers match the current search.</p>
        )}

        <div className="mfg-unit-grid mfg-spaced-notice">
          {suppliers.map((sup) => (
            <article className="mfg-unit-card" key={sup.id}>
              <div className="mfg-unit-card-top">
                <div>
                  <h3>{sup.displayName}</h3>
                  <p className="mfg-unit-address">{sup.registeredAddress.city}, {sup.registeredAddress.state}</p>
                </div>
                <span className={`business-status ${sup.complianceSummary.hasVerifiedFssai ? 'status-approved' : 'status-pending'}`}>
                  {sup.complianceSummary.hasVerifiedFssai ? 'FSSAI verified' : 'Approved supplier'}
                </span>
              </div>
              <p className="workspace-muted">{sup.submittedDetails}</p>
              <p className="mfg-unit-contact tabular-nums">
                {sup.publishedProductCount ?? 0} published products ·{' '}
                {sup.deliverySettings
                  ? `Delivery ${formatInrPaise(sup.deliverySettings.chargePaise)}`
                  : 'Delivery terms pending'}
              </p>
              <div className="ret-supplier-card-footer">
                <div className="mfg-quick-actions">
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    onClick={() => setDetailSupplierId(sup.id)}
                  >
                    View details
                  </button>
                  <button
                    type="button"
                    className="button button-primary button-sm"
                    onClick={() => onBrowseSupplier(sup.id)}
                  >
                    Browse supplier catalogue →
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {detailSupplierId && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-detail-title">
            <p className="eyebrow eyebrow-dark">Verified supplier profile</p>
            <h2 id="supplier-detail-title">
              {detailData?.manufacturer.displayName ?? 'Supplier details'}
            </h2>

            {supplierDetailQuery.isLoading && <div className="dl-notice">Loading supplier details…</div>}
            {supplierDetailQuery.isError && (
              <div className="form-feedback error" role="alert">
                <span>{errMsg(supplierDetailQuery.error)}</span>{' '}
                <button type="button" className="inline-link" onClick={() => void supplierDetailQuery.refetch()}>
                  Retry
                </button>
              </div>
            )}

            {detailData && (
              <div className="workspace-form">
                <div className="ret-branch-preview">
                  <strong>{detailData.manufacturer.legalName}</strong>
                  <span>
                    {detailData.manufacturer.registeredAddress.line1}
                    {detailData.manufacturer.registeredAddress.line2 ? `, ${detailData.manufacturer.registeredAddress.line2}` : ''}
                    {`, ${detailData.manufacturer.registeredAddress.city}, ${detailData.manufacturer.registeredAddress.state} ${detailData.manufacturer.registeredAddress.postalCode}`}
                  </span>
                  <span>
                    {detailData.manufacturer.email} · {detailData.manufacturer.phone}
                  </span>
                  {(detailData.manufacturer.gstin || detailData.manufacturer.fssaiNumber) && (
                    <span>
                      {detailData.manufacturer.gstin ? `GSTIN: ${detailData.manufacturer.gstin}` : ''}
                      {detailData.manufacturer.gstin && detailData.manufacturer.fssaiNumber ? ' · ' : ''}
                      {detailData.manufacturer.fssaiNumber ? `FSSAI: ${detailData.manufacturer.fssaiNumber}` : ''}
                    </span>
                  )}
                </div>

                <div className="ret-branch-preview">
                  <strong>
                    Compliance: {detailData.manufacturer.complianceSummary.hasVerifiedFssai ? 'Verified FSSAI record' : 'Submitted compliance'}
                  </strong>
                  <span>
                    Licence: {detailData.manufacturer.complianceSummary.licenceType ? formatEnumLabel(detailData.manufacturer.complianceSummary.licenceType) : '—'}
                    {detailData.manufacturer.complianceSummary.expiryDate ? ` · Expires ${detailData.manufacturer.complianceSummary.expiryDate}` : ''}
                  </span>
                  <span>
                    {detailData.manufacturer.deliverySettings
                      ? `Delivery charge: ${formatInrPaise(detailData.manufacturer.deliverySettings.chargePaise)}${detailData.manufacturer.deliverySettings.minimumOrderPaise != null ? ` · Min order: ${formatInrPaise(detailData.manufacturer.deliverySettings.minimumOrderPaise)}` : ''}`
                      : 'Delivery charge terms not configured yet.'}
                  </span>
                  {detailData.manufacturer.deliverySettings?.conditionsNote && (
                    <span>{detailData.manufacturer.deliverySettings.conditionsNote}</span>
                  )}
                </div>

                <div>
                  <p className="ret-timeline-heading">Published products ({detailData.products.length})</p>
                  {detailData.products.length === 0 ? (
                    <p className="workspace-muted">No published products available yet.</p>
                  ) : (
                    <div className="mfg-order-items">
                      {detailData.products.slice(0, 8).map((prod) => (
                        <div className="mfg-order-item-row" key={prod.id}>
                          <span>{prod.name} ({prod.category.name})</span>
                          <strong className="tabular-nums">
                            {prod.variants.length} {prod.variants.length === 1 ? 'variant' : 'variants'}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="admin-modal-actions mfg-spaced-notice">
              <button type="button" className="button button-ghost" onClick={() => setDetailSupplierId(null)}>
                Close
              </button>
              {detailData && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => {
                    const id = detailData.manufacturer.id;
                    setDetailSupplierId(null);
                    onBrowseSupplier(id);
                  }}
                >
                  Browse supplier catalogue →
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   4. Live Retailer Cart, Quote & Idempotent Checkout Panel
   ========================================================================== */
export function LiveRetailerCartPanel({
  session,
  branches,
  onBrowseProducts,
  onOrderCreated,
  onOpenBranches,
  isApproved = true,
}: {
  session: AuthSession;
  branches: LocationItem[];
  onBrowseProducts: () => void;
  onOrderCreated: (orderNumber: string) => void;
  onOpenBranches?: () => void;
  isApproved?: boolean;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'retailer_owner';
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'prepaid' | 'pay_on_delivery' | 'business_credit'>('pay_on_delivery');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState(() => createIdempotencyKey());

  const cartQuery = useQuery({
    queryKey: ['live-cart'],
    queryFn: () => liveApi.getCart(session.accessToken),
    enabled: isApproved,
    retry: false,
  });

  const creditQuery = useQuery({
    queryKey: ['live-credit-approvals'],
    queryFn: () => liveApi.listCreditApprovals(session.accessToken),
    enabled: isOwner && Boolean(session.user.businessId) && isApproved,
    retry: false,
  });

  const cart = cartQuery.data;
  const activeBranches = branches.filter((b) => b.status === 'active');
  const activeBranchId =
    selectedBranchId ||
    cart?.retailerBranchId ||
    activeBranches[0]?.id ||
    '';

  const quoteQuery = useQuery({
    queryKey: ['live-cart-quote', cart?.id, cart?.items.length, paymentMethod, activeBranchId],
    queryFn: () =>
      liveApi.quoteCart(session.accessToken, {
        paymentMethod,
        retailerBranchId: activeBranchId || null,
      }),
    enabled: !isDemoUser && isApproved && Boolean(cart && cart.items.length > 0),
    retry: false,
  });

  async function updateVariantQuantity(variantId: string, nextQuantity: number) {
    if (!cart) return;
    setIsMutating(true);
    setFeedback(null);
    try {
      const nextItems = cart.items
        .map((item) => (item.variantId === variantId ? { variantId: item.variantId, quantity: nextQuantity } : { variantId: item.variantId, quantity: item.quantity }))
        .filter((item) => item.quantity > 0);
      await liveApi.replaceCart(session.accessToken, {
        manufacturerBusinessId: cart.manufacturerBusinessId,
        retailerBranchId: activeBranchId || null,
        items: nextItems,
      });
      setCheckoutIdempotencyKey(createIdempotencyKey());
      await queryClient.invalidateQueries({ queryKey: ['live-cart'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsMutating(false);
    }
  }

  async function handleClearCart() {
    setIsMutating(true);
    setFeedback(null);
    try {
      await liveApi.clearCart(session.accessToken);
      setCheckoutIdempotencyKey(createIdempotencyKey());
      await queryClient.invalidateQueries({ queryKey: ['live-cart'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsMutating(false);
    }
  }

  async function handleCheckout() {
    if (!activeBranchId) {
      setFeedback({ type: 'error', message: 'Select an active receiving branch before checkout.' });
      return;
    }
    setIsCheckingOut(true);
    setFeedback(null);
    try {
      const order = await liveApi.createOrder(
        session.accessToken,
        { paymentMethod, retailerBranchId: activeBranchId },
        checkoutIdempotencyKey,
      );
      setCheckoutIdempotencyKey(createIdempotencyKey());
      setFeedback({ type: 'success', message: `Order ${order.orderNumber} submitted cleanly.` });
      await queryClient.invalidateQueries({ queryKey: ['live-cart'] });
      await queryClient.invalidateQueries({ queryKey: ['live-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['live-ret-dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['live-credit-approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['live-credit-balance'] });
      onOrderCreated(order.orderNumber);
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsCheckingOut(false);
    }
  }

  const activeCredit = creditQuery.data?.find(
    (c) => c.manufacturerBusinessId === cart?.manufacturerBusinessId && c.status === 'approved',
  );

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {cartQuery.isLoading && <div className="dl-notice">Loading cart…</div>}
      {cartQuery.isError && (
        <div className="form-feedback error" role="alert">
          <span>{errMsg(cartQuery.error)}</span>{' '}
          <button type="button" className="inline-link" onClick={() => void cartQuery.refetch()}>
            Retry
          </button>
        </div>
      )}

      {!cartQuery.isLoading && !cartQuery.isError && (!cart || cart.items.length === 0) && (
        <section className="workspace-card">
          <p className="eyebrow eyebrow-dark">Shopping cart</p>
          <h2>Review and checkout</h2>
          <p className="empty-state">Your cart is empty. Browse published dairy products to start an order.</p>
          <div className="ret-empty-actions">
            <button type="button" className="button button-primary" onClick={onBrowseProducts}>
              Browse products
            </button>
          </div>
        </section>
      )}

      {cart && cart.items.length > 0 && (
        <div className="ret-cart-layout">
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Supplier: {cart.manufacturerBusiness?.displayName ?? 'Dairy manufacturer'}</p>
                <h2>Order items ({cart.items.length})</h2>
              </div>
              <button type="button" className="button button-ghost button-sm" disabled={isDemoUser || isMutating} onClick={() => void handleClearCart()}>
                Clear cart
              </button>
            </div>

            {isDemoUser && (
              <div className="review-notice">
                Read-only demo: Cart modifications, quoting, and wholesale checkout are disabled.
              </div>
            )}

            <div className="ret-cart-list">
              {cart.items.map((item) => {
                const step = item.variant.quantityIncrement ?? item.variant.moq;
                const quoteLine = quoteQuery.data?.lines.find((l) => l.variantId === item.variantId);
                return (
                  <article className="ret-cart-item" key={item.id}>
                    <div className="ret-cart-info">
                      <div className="ret-cart-title-row">
                        <strong>{item.variant.product.name} — {item.variant.displayName}</strong>
                        <span className="mfg-sku-tag">{item.variant.sku}</span>
                      </div>
                      <p className="workspace-muted">
                        MOQ {item.variant.moq}{item.variant.quantityIncrement ? ` · Step +${item.variant.quantityIncrement}` : ''}
                        {quoteLine ? ` · Server rate ${formatInrPaise(quoteLine.unitPricePaise)} / ${item.variant.saleUnit}` : ''}
                      </p>
                    </div>
                    <div className="ret-cart-controls">
                      <div className="ret-qty-stepper">
                        <button
                          type="button"
                          className="ret-qty-btn"
                          disabled={isDemoUser || isMutating}
                          onClick={() =>
                            void updateVariantQuantity(
                              item.variantId,
                              item.quantity - step < item.variant.moq ? 0 : item.quantity - step,
                            )
                          }
                        >
                          −
                        </button>
                        <strong className="tabular-nums">{item.quantity}</strong>
                        <button
                          type="button"
                          className="ret-qty-btn"
                          disabled={isDemoUser || isMutating}
                          onClick={() => void updateVariantQuantity(item.variantId, item.quantity + step)}
                        >
                          +
                        </button>
                      </div>
                      {quoteLine && <strong className="tabular-nums">{formatInrPaise(quoteLine.lineTotalPaise)}</strong>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="workspace-card mfg-sticky-card">
            <p className="eyebrow eyebrow-dark">Server-verified quote</p>
            <h2>Checkout summary</h2>

            <div className="ret-checkout-fields">
              {activeBranches.length === 0 && (
                <div className="review-notice">
                  Checkout requires an active receiving branch. Add or activate a branch first.
                  {onOpenBranches && (
                    <>
                      {' '}
                      <button type="button" className="inline-link" onClick={onOpenBranches}>
                        Manage branches
                      </button>
                    </>
                  )}
                </div>
              )}

              <label className="form-field">
                <span>Receiving branch</span>
                <select value={activeBranchId} onChange={(e) => setSelectedBranchId(e.target.value)} disabled={isDemoUser} required>
                  <option value="">Select branch…</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Payment method (simulated)</span>
                <select
                  value={paymentMethod}
                  disabled={isDemoUser}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                >
                  <option value="pay_on_delivery">Pay on delivery (Simulated)</option>
                  <option value="prepaid">Prepaid (Simulated transfer)</option>
                  <option value="business_credit">
                    {isOwner
                      ? `Business credit ${activeCredit ? `(Approved: ${activeCredit.paymentTermDays ?? 14}d)` : '(Requires approval)'}`
                      : 'Business credit (Checked at quote)'}
                  </option>
                </select>
              </label>

              {isOwner && creditQuery.isError && (
                <div className="form-feedback error" role="alert">
                  <span>Could not verify credit approvals: {errMsg(creditQuery.error)}</span>{' '}
                  <button type="button" className="inline-link" onClick={() => void creditQuery.refetch()}>
                    Retry
                  </button>
                </div>
              )}
            </div>

            {quoteQuery.isLoading && <div className="dl-notice">Calculating server quote…</div>}
            {quoteQuery.isError && (
              <div className="form-feedback error" role="alert">
                <span>{errMsg(quoteQuery.error)}</span>{' '}
                <button type="button" className="inline-link" onClick={() => void quoteQuery.refetch()}>
                  Retry
                </button>
              </div>
            )}

            {quoteQuery.data && (
              <div className="order-history mfg-spaced-notice">
                <p className="order-total"><span>Subtotal</span><strong className="tabular-nums">{formatInrPaise(quoteQuery.data.subtotalPaise)}</strong></p>
                <p className="order-total"><span>Delivery charge</span><strong className="tabular-nums">{formatInrPaise(quoteQuery.data.deliveryChargePaise)}</strong></p>
                {quoteQuery.data.minimumOrderPaise != null && (
                  <p className="order-total"><span>Minimum order value</span><strong className="tabular-nums">{formatInrPaise(quoteQuery.data.minimumOrderPaise)}</strong></p>
                )}
                <p className="order-total order-total-final"><span>Total</span><strong className="tabular-nums">{formatInrPaise(quoteQuery.data.totalPaise)}</strong></p>
                {quoteQuery.data.deliveryConditionsNote && (
                  <p className="workspace-muted">{quoteQuery.data.deliveryConditionsNote}</p>
                )}
                {quoteQuery.data.credit && (
                  <div className="ret-branch-preview">
                    <strong>Credit terms: {quoteQuery.data.credit.termsText}</strong>
                    <span className="tabular-nums">
                      Limit:{' '}
                      {quoteQuery.data.credit.creditLimitPaise != null
                        ? formatInrPaise(quoteQuery.data.credit.creditLimitPaise)
                        : 'Not capped'}
                      {' · '}Current outstanding: {formatInrPaise(quoteQuery.data.credit.outstandingPaise)}
                    </span>
                    <span className="tabular-nums">
                      Projected outstanding: {formatInrPaise(quoteQuery.data.credit.projectedOutstandingPaise)}
                      {quoteQuery.data.credit.dueDate ? ` · Due date: ${quoteQuery.data.credit.dueDate}` : ''}
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="button button-primary button-large"
              disabled={isDemoUser || isCheckingOut || quoteQuery.isLoading || quoteQuery.isError || !activeBranchId}
              onClick={() => void handleCheckout()}
            >
              {isDemoUser ? 'Read-only demo' : isCheckingOut ? 'Submitting order…' : 'Place wholesale order'}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   5. Live Retailer Orders & Track Delivery Panel
   ========================================================================== */
export function LiveRetailerOrdersPanel({
  session,
  mode = 'orders',
  recentOrderNotice = null,
  onDismissOrderNotice,
}: {
  session: AuthSession;
  mode?: 'orders' | 'tracking';
  recentOrderNotice?: string | null;
  onDismissOrderNotice?: () => void;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(mode === 'tracking' ? 'active_deliveries' : 'all');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<LiveInvoice | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<LiveOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [complaintOrder, setComplaintOrder] = useState<LiveOrder | null>(null);
  const [complaintType, setComplaintType] = useState<'damaged' | 'missing' | 'expired'>('damaged');
  const [complaintDesc, setComplaintDesc] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['live-orders'],
    queryFn: () => liveApi.listOrders(session.accessToken),
    retry: false,
  });

  async function refreshOrders() {
    await queryClient.invalidateQueries({ queryKey: ['live-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['live-ret-dashboard'] });
  }

  async function recordPrepaid(order: LiveOrder) {
    setBusyOrderId(order.id);
    setFeedback(null);
    try {
      await liveApi.recordPrepaidPayment(session.accessToken, order.id);
      setFeedback({ type: 'success', message: `Simulated prepaid payment recorded for ${order.orderNumber}.` });
      await refreshOrders();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyOrderId(null);
    }
  }

  async function submitCancel(event: FormEvent) {
    event.preventDefault();
    if (!cancelModalOrder) return;
    setBusyOrderId(cancelModalOrder.id);
    setFeedback(null);
    try {
      if (cancelModalOrder.status === 'submitted') {
        await liveApi.cancelOrder(session.accessToken, cancelModalOrder.id, cancelReason.trim() || undefined);
        setFeedback({ type: 'success', message: `Order ${cancelModalOrder.orderNumber} cancelled.` });
      } else {
        await liveApi.requestCancellation(session.accessToken, cancelModalOrder.id, cancelReason.trim());
        setFeedback({ type: 'success', message: `Cancellation requested for ${cancelModalOrder.orderNumber}.` });
      }
      setCancelModalOrder(null);
      setCancelReason('');
      await refreshOrders();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyOrderId(null);
    }
  }

  async function submitComplaint(event: FormEvent) {
    event.preventDefault();
    if (!complaintOrder) return;
    setBusyOrderId(complaintOrder.id);
    setFeedback(null);
    try {
      await liveApi.createComplaint(session.accessToken, complaintOrder.id, {
        type: complaintType,
        description: complaintDesc.trim(),
      });
      setFeedback({ type: 'success', message: `Complaint submitted for ${complaintOrder.orderNumber}.` });
      setComplaintOrder(null);
      setComplaintDesc('');
      await refreshOrders();
      await queryClient.invalidateQueries({ queryKey: ['live-complaints'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyOrderId(null);
    }
  }

  const filterOptions =
    mode === 'tracking'
      ? [
          'active_deliveries',
          'all',
          'dispatched',
          'accepted',
          'reserved',
          'processing',
          'completed',
          'cancellation_requested',
          'exception',
          'cancelled',
          'rejected',
        ]
      : [
          'all',
          'submitted',
          'accepted',
          'reserved',
          'processing',
          'dispatched',
          'cancellation_requested',
          'completed',
          'rejected',
          'cancelled',
          'exception',
        ];

  const orders = (ordersQuery.data ?? []).filter((o) => {
    if (statusFilter === 'active_deliveries') {
      if (!['accepted', 'reserved', 'processing', 'dispatched'].includes(o.status)) return false;
    } else if (statusFilter !== 'all' && o.status !== statusFilter) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.manufacturerBusiness.displayName.toLowerCase().includes(q) ||
      o.retailerBranch.name.toLowerCase().includes(q) ||
      (o.delivery?.trackingReference?.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <div className="workspace-content">
      {recentOrderNotice && (
        <div className="form-feedback success" role="status">
          <span>{recentOrderNotice}</span>
          {onDismissOrderNotice && (
            <>
              {' '}
              <button type="button" className="inline-link" onClick={onDismissOrderNotice}>
                Dismiss
              </button>
            </>
          )}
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
            <p className="eyebrow eyebrow-dark">{mode === 'tracking' ? 'Delivery tracking' : 'Order history'}</p>
            <h2>{mode === 'tracking' ? 'Track active deliveries' : 'My wholesale orders'} ({orders.length})</h2>
          </div>
        </div>

        <div className="mfg-filter-bar">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search order #, supplier, branch, or tracking ref…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className="mfg-chip-group">
            {filterOptions.map((st) => (
              <button
                key={st}
                type="button"
                className={`mfg-filter-chip ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'active_deliveries' ? 'Active deliveries' : formatEnumLabel(st)}
              </button>
            ))}
          </div>
        </div>

        {ordersQuery.isLoading && <div className="dl-notice">Loading orders…</div>}
        {ordersQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>{errMsg(ordersQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void ordersQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!ordersQuery.isLoading && !ordersQuery.isError && orders.length === 0 && (
          <p className="empty-state">No orders found.</p>
        )}

        <div className="mfg-order-stack">
          {orders.map((order) => {
            const canRequestCancel = ['accepted', 'reserved', 'processing', 'dispatched'].includes(order.status);
            const canComplain = ['dispatched', 'completed', 'exception'].includes(order.status);
            const delivery = order.delivery;
            const stages = [
              { label: 'Submitted', reached: true },
              { label: 'Accepted', reached: ['accepted', 'reserved', 'processing', 'dispatched', 'completed'].includes(order.status) },
              { label: 'Allocated & Processing', reached: ['reserved', 'processing', 'dispatched', 'completed'].includes(order.status) },
              { label: 'Dispatched', reached: ['dispatched', 'completed'].includes(order.status) },
              { label: 'In transit', reached: delivery?.status === 'in_transit' || delivery?.status === 'delivered' || order.status === 'completed' },
              { label: 'Delivered', reached: delivery?.status === 'delivered' || order.status === 'completed' },
            ];

            return (
              <article className="mfg-order-card" key={order.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong className="tabular-nums">{order.orderNumber}</strong>
                      <span className={`business-status ${badgeClassForStatus(order.status)}`}>{formatEnumLabel(order.status)}</span>
                      {order.payment && (
                        <span className={`business-status ${badgeClassForStatus(order.payment.status)}`}>
                          {formatEnumLabel(order.payment.method)}: {formatEnumLabel(order.payment.status)}
                        </span>
                      )}
                      {delivery?.trackingReference && (
                        <span className="mfg-sku-tag tabular-nums">Ref: {delivery.trackingReference}</span>
                      )}
                    </div>
                    <p className="mfg-order-customer">
                      {order.manufacturerBusiness.displayName} → {order.retailerBranch.name}
                      {order.productionUnit ? ` · From ${order.productionUnit.name}` : ''}
                    </p>
                  </div>
                  <div className="mfg-order-total-box">
                    <span>Total</span>
                    <strong className="tabular-nums">{formatInrPaise(order.totalPaise)}</strong>
                  </div>
                </div>

                {mode === 'tracking' && (
                  <div className="ret-tracking-stepper">
                    {delivery?.status === 'exception' ? (
                      <span className="business-status status-rejected">Delivery exception recorded</span>
                    ) : (
                      stages.map((st) => (
                        <div className={`mfg-delivery-step ${st.reached ? 'done' : ''}`} key={st.label}>
                          <span className="mfg-delivery-dot" aria-hidden="true" />
                          <span>{st.label}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                <div className="mfg-order-items">
                  {order.items.map((item) => (
                    <div className="mfg-order-item-row" key={item.id}>
                      <span>{item.productName} ({item.variantName}) × {item.quantity} {item.saleUnit}</span>
                      <strong className="tabular-nums">{formatInrPaise(item.lineTotalPaise)}</strong>
                    </div>
                  ))}
                </div>

                {delivery && (
                  <div className="ret-timeline-wrap">
                    <div className="ret-branch-preview">
                      <strong>
                        Dispatch mode: {formatEnumLabel(delivery.mode)}
                        {delivery.trackingReference ? ` · Ref: ${delivery.trackingReference}` : ''}
                      </strong>
                      {(delivery.personnelName || delivery.personnelPhone) && (
                        <span>
                          Driver: {[delivery.personnelName, delivery.personnelPhone].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {(delivery.partnerName || delivery.bookingReference) && (
                        <span>
                          Carrier: {[delivery.partnerName, delivery.bookingReference ? `Booking ${delivery.bookingReference}` : null].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {delivery.pickupNotes && (
                        <span>Pickup notes: {delivery.pickupNotes}</span>
                      )}
                      {delivery.proofOfDeliveryNote && (
                        <span>POD: {delivery.proofOfDeliveryNote}</span>
                      )}
                    </div>
                    {delivery.events.length > 0 && (
                      <div className="mfg-spaced-notice">
                        <p className="ret-timeline-heading">Delivery events ({formatEnumLabel(delivery.mode)})</p>
                        <div className="ret-timeline">
                          {delivery.events.map((ev) => (
                            <div className="ret-timeline-dot" key={ev.id}>
                              <strong>{formatEnumLabel(ev.toStatus)}</strong>
                              <span>{ev.note ?? 'Status updated'} · {new Date(ev.createdAt).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="mfg-order-footer">
                  <div className="mfg-quick-actions">
                    {order.invoice && (
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        onClick={() =>
                          void liveApi
                            .getOrderInvoice(session.accessToken, order.id)
                            .then(setInvoiceModal)
                            .catch((e) => setFeedback({ type: 'error', message: errMsg(e) }))
                        }
                      >
                        Invoice {order.invoice.invoiceNumber}
                      </button>
                    )}
                  </div>

                  <div className="admin-actions">
                    {!isDemoUser &&
                      order.payment?.method === 'prepaid' &&
                      order.payment.status === 'awaiting_payment' &&
                      !['rejected', 'cancelled', 'exception'].includes(order.status) && (
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={busyOrderId === order.id}
                          onClick={() => void recordPrepaid(order)}
                        >
                          Record simulated prepayment
                        </button>
                    )}

                    {!isDemoUser && (order.status === 'submitted' || canRequestCancel) && (
                      <button
                        type="button"
                        className="button button-secondary button-sm"
                        disabled={busyOrderId === order.id}
                        onClick={() => {
                          setCancelModalOrder(order);
                          setCancelReason('');
                        }}
                      >
                        {order.status === 'submitted' ? 'Cancel order' : 'Request cancellation'}
                      </button>
                    )}

                    {!isDemoUser && canComplain && (
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        onClick={() => {
                          setComplaintOrder(order);
                          setComplaintDesc('');
                        }}
                      >
                        Report complaint
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {cancelModalOrder && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="ret-cancel-title">
            <p className="eyebrow eyebrow-dark">Order cancellation</p>
            <h2 id="ret-cancel-title">{cancelModalOrder.orderNumber}</h2>
            <form className="workspace-form" onSubmit={submitCancel}>
              <label className="form-field">
                <span>Reason {cancelModalOrder.status === 'submitted' ? '(optional)' : '(min 3 chars)'}</span>
                <textarea
                  rows={3}
                  required={cancelModalOrder.status !== 'submitted'}
                  minLength={cancelModalOrder.status !== 'submitted' ? 3 : 0}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setCancelModalOrder(null)}>Back</button>
                <button type="submit" className="button button-primary" disabled={busyOrderId === cancelModalOrder.id}>
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {complaintOrder && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="ret-cmp-title">
            <p className="eyebrow eyebrow-dark">Report order issue</p>
            <h2 id="ret-cmp-title">Complaint on {complaintOrder.orderNumber}</h2>
            <form className="workspace-form" onSubmit={submitComplaint}>
              <label className="form-field">
                <span>Issue type</span>
                <select value={complaintType} onChange={(e) => setComplaintType(e.target.value as typeof complaintType)}>
                  <option value="damaged">Damaged goods</option>
                  <option value="missing">Missing quantity</option>
                  <option value="expired">Expired / near-expiry goods</option>
                </select>
              </label>
              <label className="form-field">
                <span>Description (min 5 characters)</span>
                <textarea rows={3} minLength={5} required value={complaintDesc} onChange={(e) => setComplaintDesc(e.target.value)} />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setComplaintOrder(null)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={busyOrderId === complaintOrder.id}>
                  Submit complaint
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invoiceModal && <LiveInvoiceModal invoice={invoiceModal} onClose={() => setInvoiceModal(null)} />}
    </div>
  );
}

/* ==========================================================================
   6. Live Retailer Credit & Balance Panel (Owner-only)
   ========================================================================== */
export function LiveRetailerCreditPanel({ session }: { session: AuthSession }) {
  const isOwner = session.user.role === 'retailer_owner';

  const creditQuery = useQuery({
    queryKey: ['live-credit-approvals'],
    queryFn: () => liveApi.listCreditApprovals(session.accessToken),
    enabled: isOwner && Boolean(session.user.businessId),
    retry: false,
  });

  const approvals = creditQuery.data ?? [];

  const balanceQueries = useQueries({
    queries: approvals.map((row) => ({
      queryKey: ['live-credit-balance', row.id],
      queryFn: () => liveApi.getCreditBalance(session.accessToken, row.id),
      enabled: isOwner && Boolean(session.user.businessId),
      retry: false,
    })),
  });

  if (!isOwner) {
    return (
      <div className="workspace-content">
        <StaffPermissionNotice
          title="Owner access required"
          message="Only the retailer owner can inspect approved business credit lines and open credit balances."
        />
      </div>
    );
  }

  if (!session.user.businessId) {
    return (
      <div className="workspace-content">
        <div className="review-notice">Create and link a retailer business profile to view manufacturer credit approvals.</div>
      </div>
    );
  }

  const approvedLinesCount = approvals.filter((row) => row.status === 'approved').length;
  const totalOutstandingPaise = approvals.reduce((sum, row, index) => {
    const balance = balanceQueries[index]?.data;
    return sum + (balance?.outstandingPaise ?? row.outstandingPaise);
  }, 0);
  const totalOpenCreditOrders = balanceQueries.reduce(
    (sum, q) => sum + (q.data?.openCreditOrders.length ?? 0),
    0,
  );
  const anyBalanceLoaded = balanceQueries.some((q) => Boolean(q.data));

  return (
    <div className="workspace-content">
      <div className="workspace-summary-grid">
        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Approved credit lines</p></div>
          <strong>{creditQuery.isLoading ? '…' : approvedLinesCount}</strong>
          <span>{approvals.length} total manufacturer credit records</span>
        </article>
        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Total outstanding</p></div>
          <strong className="tabular-nums">
            {creditQuery.isLoading ? '…' : formatInrPaise(totalOutstandingPaise)}
          </strong>
          <span>Unsettled business credit orders</span>
        </article>
        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Open credit orders</p></div>
          <strong>{creditQuery.isLoading ? '…' : anyBalanceLoaded ? totalOpenCreditOrders : 0}</strong>
          <span>Pending credit settlement</span>
        </article>
      </div>

      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">B2B Credit</p>
            <h2>Manufacturer credit lines &amp; balances ({approvals.length})</h2>
          </div>
        </div>

        {creditQuery.isLoading && <div className="dl-notice">Loading credit lines…</div>}
        {creditQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>{errMsg(creditQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void creditQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!creditQuery.isLoading && !creditQuery.isError && approvals.length === 0 && (
          <p className="empty-state">
            No manufacturer credit lines are configured for your business yet. Approved suppliers can extend credit terms after order verification.
          </p>
        )}

        <div className="mfg-order-stack">
          {approvals.map((row, index) => {
            const balanceQuery = balanceQueries[index];
            const balance = balanceQuery?.data;
            const limitPaise = balance?.creditLimitPaise ?? row.creditLimitPaise;
            const outstandingPaise = balance?.outstandingPaise ?? row.outstandingPaise;
            const availablePaise =
              limitPaise != null ? Math.max(0, limitPaise - outstandingPaise) : null;
            const paymentTermDays = balance?.paymentTermDays ?? row.paymentTermDays;
            const openOrders = balance?.openCreditOrders ?? [];

            return (
              <article className="mfg-order-card" key={row.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong>{row.manufacturerBusiness?.displayName ?? row.manufacturerBusinessId}</strong>
                      <span className={`business-status ${badgeClassForStatus(row.status)}`}>
                        {formatEnumLabel(row.status)}
                      </span>
                      {paymentTermDays != null && (
                        <span className="dl-badge dl-badge-neutral tabular-nums">
                          Net {paymentTermDays} days
                        </span>
                      )}
                    </div>
                    <p className="mfg-order-customer">{row.termsText}</p>
                  </div>
                  <div className="mfg-order-total-box">
                    <span>Available credit</span>
                    <strong className="tabular-nums">
                      {availablePaise != null ? formatInrPaise(availablePaise) : 'Not capped'}
                    </strong>
                  </div>
                </div>

                <div className="ret-order-breakdown tabular-nums">
                  <span>
                    Credit limit:{' '}
                    <strong>{limitPaise != null ? formatInrPaise(limitPaise) : 'No cap'}</strong>
                  </span>
                  <span>
                    Outstanding: <strong>{formatInrPaise(outstandingPaise)}</strong>
                  </span>
                  <span>
                    Open credit orders: <strong>{balance ? openOrders.length : '…'}</strong>
                  </span>
                </div>

                <div className="mfg-spaced-notice">
                  {balanceQuery?.isLoading && <div className="dl-notice">Loading open credit balance…</div>}
                  {balanceQuery?.isError && (
                    <div className="form-feedback error" role="alert">
                      <span>Could not load balance details: {errMsg(balanceQuery.error)}</span>{' '}
                      <button type="button" className="inline-link" onClick={() => void balanceQuery.refetch()}>
                        Retry
                      </button>
                    </div>
                  )}
                  {balance && openOrders.length === 0 && (
                    <p className="workspace-muted">No open credit orders awaiting settlement.</p>
                  )}
                  {balance && openOrders.length > 0 && (
                    <div className="dl-table-wrap">
                      <table className="dl-table">
                        <thead>
                          <tr>
                            <th>Order #</th>
                            <th>Status</th>
                            <th>Amount</th>
                            <th>Due date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {openOrders.map((ord) => (
                            <tr key={ord.id}>
                              <td className="tabular-nums"><strong>{ord.orderNumber}</strong></td>
                              <td>
                                <span className={`business-status ${badgeClassForStatus(ord.status)}`}>
                                  {formatEnumLabel(ord.status)}
                                </span>
                              </td>
                              <td className="tabular-nums">{formatInrPaise(ord.totalPaise)}</td>
                              <td className="tabular-nums">{ord.payment?.dueDate ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
