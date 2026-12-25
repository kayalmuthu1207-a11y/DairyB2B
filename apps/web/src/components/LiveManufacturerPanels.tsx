import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type AuthSession } from '../lib/api';
import {
  badgeClassForStatus,
  formatEnumLabel,
  formatInrPaise,
  liveApi,
  type LiveDeliveryProvider,
  type LiveInvoice,
  type LiveOrder,
  type LiveProduct,
  type LiveProductVariant,
} from '../lib/marketplace-api';
import { LiveInvoiceModal } from './SharedWorkspacePanels';
import { StaffIdentityBanner, StaffPermissionNotice } from './StaffAccessUI';

type Feedback = { type: 'error' | 'success'; message: string };
type LocationItem = { id: string; name: string; status: string };

function errMsg(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

/* ==========================================================================
   1. Live Manufacturer Overview Dashboard
   ========================================================================== */
export function LiveManufacturerOverviewPanel({
  session,
  business,
  businessLoading,
  needsBusinessSetup,
  businessError,
  locationCount,
  locationsLoading,
  locationsError,
  onOpenProfile,
  onNavigate,
}: {
  session: AuthSession;
  business?: { displayName: string; status: string; expiryAlertLeadDays: number | null };
  businessLoading: boolean;
  needsBusinessSetup: boolean;
  businessError?: string;
  locationCount?: number;
  locationsLoading: boolean;
  locationsError?: string;
  onOpenProfile: () => void;
  onNavigate: (section: string) => void;
}) {
  const isStaff = session.user.role === 'manufacturer_staff';

  const dashboardQuery = useQuery({
    queryKey: ['live-mfg-dashboard', session.user.businessId],
    queryFn: () => liveApi.getManufacturerDashboard(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const unreadQuery = useQuery({
    queryKey: ['live-notifications-unread'],
    queryFn: () => liveApi.getUnreadNotificationCount(session.accessToken),
    retry: false,
  });

  const ordersQuery = useQuery({
    queryKey: ['live-orders', 'overview'],
    queryFn: () => liveApi.listOrders(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const dash = dashboardQuery.data;
  const orders = ordersQuery.data ?? [];
  const awaitingDispatch =
    (dash?.orderCountsByStatus.submitted ?? 0) +
    (dash?.orderCountsByStatus.accepted ?? 0) +
    (dash?.orderCountsByStatus.reserved ?? 0) +
    (dash?.orderCountsByStatus.processing ?? 0);

  const stageRows = [
    { key: 'submitted', label: 'Submitted' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'reserved', label: 'FEFO Reserved' },
    { key: 'processing', label: 'Processing' },
    { key: 'dispatched', label: 'Dispatched' },
    { key: 'completed', label: 'Completed' },
  ];
  const maxStage = Math.max(1, ...stageRows.map((s) => dash?.orderCountsByStatus[s.key] ?? 0));
  const maxStock = Math.max(1, ...(dash?.stockByUnit.map((u) => u.onHand) ?? [1]));

  return (
    <div className="workspace-content">
      <StaffIdentityBanner session={session} workspaceType="manufacturer" businessName={business?.displayName} />

      {business?.status === 'pending_review' && (
        <div className="review-notice">
          Your manufacturer profile is awaiting administrator approval. You can prepare draft products and production units while review is pending.
        </div>
      )}
      {business?.status === 'rejected' && (
        <div className="form-feedback error">
          Your business verification was rejected. Update your Business Profile and Compliance records for re-review.
        </div>
      )}
      {business?.status === 'suspended' && (
        <div className="form-feedback error">
          Your business is currently suspended. New order acceptance and in-flight fulfilment mutations are blocked.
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
          <div className="mfg-kpi-head"><p>Production units</p></div>
          <strong>
            {businessLoading || locationsLoading ? '…' : locationsError ? 'Error' : needsBusinessSetup ? '—' : (locationCount ?? 0)}
          </strong>
          <span>{locationsError ?? (business ? 'Assigned plant locations' : 'Complete business setup')}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Published products</p></div>
          <strong>{dashboardQuery.isLoading ? '…' : dashboardQuery.isError ? 'Unavailable' : (dash?.publishedProductCount ?? 0)}</strong>
          <span>{dash ? `${unreadQuery.data?.unreadCount ?? 0} unread notifications` : 'Live catalog count'}</span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Expiring batches</p></div>
          <strong>{dashboardQuery.isLoading ? '…' : dashboardQuery.isError ? 'Unavailable' : (dash?.expiringBatchCount ?? 0)}</strong>
          <span>
            {business?.expiryAlertLeadDays != null
              ? `Within ${business.expiryAlertLeadDays}-day alert window`
              : 'Configure alert lead days in Orders/Settings'}
          </span>
        </article>

        <article className="workspace-summary-card mfg-kpi-card">
          <div className="mfg-kpi-head"><p>Orders in pipeline</p></div>
          <strong>{dashboardQuery.isLoading ? '…' : dashboardQuery.isError ? 'Unavailable' : awaitingDispatch}</strong>
          <span>
            {dash
              ? `${dash.totalOrders} total · ${formatInrPaise(dash.completedTotalPaise)} completed`
              : 'Live order metrics'}
          </span>
        </article>
      </div>

      {businessError && <p className="form-feedback error" role="alert">{businessError}</p>}
      {locationsError && <p className="form-feedback error" role="alert">{locationsError}</p>}
      {dashboardQuery.isError && <p className="form-feedback error" role="alert">{errMsg(dashboardQuery.error)}</p>}

      {dash && (
        <div className="mfg-overview-grid">
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Fulfilment pipeline</p>
                <h2>Order stage distribution</h2>
              </div>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigate('Orders')}>
                Manage orders
              </button>
            </div>
            <div className="mfg-bar-chart">
              {stageRows.map((stage) => {
                const count = dash.orderCountsByStatus[stage.key] ?? 0;
                const pct = Math.round((count / maxStage) * 100);
                return (
                  <div className="mfg-bar-row" key={stage.key}>
                    <div className="mfg-bar-meta">
                      <span>{stage.label}</span>
                      <strong className="tabular-nums">{count}</strong>
                    </div>
                    <div className="mfg-bar-track">
                      <div className="mfg-bar-fill" style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div>
                <p className="eyebrow eyebrow-dark">Unit stock balance</p>
                <h2>On-hand &amp; reserved</h2>
              </div>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigate('Inventory')}>
                Open Inventory
              </button>
            </div>
            {dash.stockByUnit.length === 0 ? (
              <p className="empty-state">No production units configured yet.</p>
            ) : (
              <div className="mfg-stock-summary-list">
                {dash.stockByUnit.map((unit) => {
                  const pct = Math.round((unit.onHand / maxStock) * 100);
                  return (
                    <div className="mfg-stock-summary-row" key={unit.unitId}>
                      <div className="mfg-stock-summary-top">
                        <div>
                          <strong>{unit.unitName}</strong>
                          <span>Available: {unit.available} · Reserved: {unit.reserved}</span>
                        </div>
                        <span className={`business-status ${badgeClassForStatus(unit.status)}`}>{unit.status}</span>
                      </div>
                      <div className="mfg-stock-meter">
                        <div className="mfg-stock-meter-fill" style={{ width: `${unit.onHand > 0 ? Math.max(8, pct) : 0}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {orders.length > 0 && (
        <section className="workspace-card mfg-overview-wide">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Recent orders</p>
              <h2>Latest buyer activity</h2>
            </div>
            <div className="mfg-quick-actions">
              <button type="button" className="button button-primary button-sm" onClick={() => onNavigate('Products')}>
                Catalogue
              </button>
              <button type="button" className="button button-secondary button-sm" onClick={() => onNavigate('Compliance')}>
                Compliance
              </button>
            </div>
          </div>
          <div className="mfg-activity-feed">
            {orders.slice(0, 5).map((o) => (
              <div className="mfg-activity-item" key={o.id}>
                <span className="mfg-activity-dot" aria-hidden="true" />
                <div className="mfg-activity-body">
                  <div className="mfg-activity-title">
                    <strong className="tabular-nums">{o.orderNumber}</strong> · {o.retailerBusiness.displayName} ({o.retailerBranch.name})
                  </div>
                  <span>{formatEnumLabel(o.status)} · {formatInrPaise(o.totalPaise)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ==========================================================================
   2. Live Manufacturer Products, Variants, Price Tiers & Availability
   ========================================================================== */
export function LiveManufacturerProductsPanel({
  session,
  units,
}: {
  session: AuthSession;
  units: LocationItem[];
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner';
  const canEdit = isOwner && !isDemoUser;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [editingVariant, setEditingVariant] = useState<LiveProductVariant | null>(null);
  const [tierDraft, setTierDraft] = useState('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: ['live-mfg-products'],
    queryFn: () => liveApi.listProducts(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ['product-categories'],
    queryFn: () => liveApi.listCategories(session.accessToken),
    enabled: canEdit,
    retry: false,
  });

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ['live-mfg-products'] });
    await queryClient.invalidateQueries({ queryKey: ['live-mfg-dashboard'] });
  }

  async function handleCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setIsCreatingProduct(true);
    setFeedback(null);
    try {
      const created = await liveApi.createProduct(session.accessToken, {
        categoryId: String(data.get('categoryId') ?? ''),
        brandName: String(data.get('brandName') ?? '').trim() || undefined,
        name: String(data.get('name') ?? '').trim(),
        description: String(data.get('description') ?? '').trim(),
        ingredients: String(data.get('ingredients') ?? '').trim() || null,
        allergenInfo: String(data.get('allergenInfo') ?? '').trim() || null,
        storageNotes: String(data.get('storageNotes') ?? '').trim() || null,
        shelfLifeNotes: String(data.get('shelfLifeNotes') ?? '').trim() || null,
      });
      form.reset();
      setExpandedProductId(created.id);
      setFeedback({ type: 'success', message: `Draft product "${created.name}" created. Add a variant, price tier, and unit availability before publishing.` });
      await refreshAll();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsCreatingProduct(false);
    }
  }

  async function handleProductStatus(product: LiveProduct, status: 'published' | 'draft' | 'archived') {
    setBusyActionId(product.id);
    setFeedback(null);
    try {
      await liveApi.updateProduct(session.accessToken, product.id, { status });
      setFeedback({ type: 'success', message: `"${product.name}" is now ${status}.` });
      await refreshAll();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleAddVariant(event: FormEvent<HTMLFormElement>, productId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const incRaw = String(data.get('quantityIncrement') ?? '').trim();
    setBusyActionId(productId);
    setFeedback(null);
    try {
      const created = await liveApi.createVariant(session.accessToken, productId, {
        sku: String(data.get('sku') ?? '').trim(),
        displayName: String(data.get('displayName') ?? '').trim(),
        packageDescription: String(data.get('packageDescription') ?? '').trim() || String(data.get('displayName') ?? '').trim(),
        packageSizeText: String(data.get('packageSizeText') ?? '').trim() || null,
        saleUnit: String(data.get('saleUnit') ?? '').trim(),
        moq: Number(data.get('moq')),
        quantityIncrement: incRaw ? Number(incRaw) : null,
      });
      const firstPrice = Number(data.get('initialPriceRs'));
      if (Number.isFinite(firstPrice) && firstPrice > 0) {
        await liveApi.replacePriceTiers(session.accessToken, created.id, [
          { minQuantity: created.moq, unitPricePaise: Math.round(firstPrice * 100) },
        ]);
      }
      form.reset();
      setFeedback({ type: 'success', message: `Variant ${created.sku} added.` });
      await refreshAll();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyActionId(null);
    }
  }

  async function toggleUnitAvailability(variant: LiveProductVariant, unitId: string) {
    const currentlyAvailable = variant.unitAvailabilities.some(
      (u) => u.productionUnitId === unitId && u.isAvailable,
    );
    setBusyActionId(variant.id);
    setFeedback(null);
    try {
      await liveApi.setVariantAvailability(session.accessToken, variant.id, [
        { productionUnitId: unitId, isAvailable: !currentlyAvailable },
      ]);
      await refreshAll();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyActionId(null);
    }
  }

  async function saveTiers(event: FormEvent) {
    event.preventDefault();
    if (!editingVariant) return;
    setBusyActionId(editingVariant.id);
    setFeedback(null);
    try {
      const parsed = tierDraft
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [qtyStr, rsStr] = line.split(/[:,]/).map((s) => s.trim());
          return {
            minQuantity: Number(qtyStr),
            unitPricePaise: Math.round(Number(rsStr) * 100),
          };
        });
      await liveApi.replacePriceTiers(session.accessToken, editingVariant.id, parsed);
      setEditingVariant(null);
      setFeedback({ type: 'success', message: 'Wholesale price tiers updated.' });
      await refreshAll();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyActionId(null);
    }
  }

  const products = productsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Creating products, managing variants, editing price tiers, and toggling unit availability are disabled.
        </div>
      )}

      <div className="mfg-two-col-layout">
        {canEdit && (
          <section className="workspace-card mfg-sticky-card">
            <p className="eyebrow eyebrow-dark">Product catalogue</p>
            <h2>Create dairy product</h2>
            <p className="workspace-muted">Products begin as drafts until variants, MOQ price tiers, and active production units are configured.</p>
            <form className="workspace-form" onSubmit={handleCreateProduct}>
              <label className="form-field">
                <span>Dairy category</span>
                <select name="categoryId" required>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Product name</span>
                <input name="name" minLength={2} maxLength={160} required placeholder="Toned Fresh Milk" />
              </label>
              <label className="form-field">
                <span>Brand name (optional, defaults to business)</span>
                <input name="brandName" maxLength={160} placeholder="Milko Farms" />
              </label>
              <label className="form-field">
                <span>Description</span>
                <textarea name="description" rows={2} minLength={2} maxLength={2000} required />
              </label>
              <div className="workspace-form-grid">
                <label className="form-field">
                  <span>Storage notes</span>
                  <input name="storageNotes" placeholder="Keep refrigerated 2°C–4°C" />
                </label>
                <label className="form-field">
                  <span>Shelf life notes</span>
                  <input name="shelfLifeNotes" placeholder="4 days from packaging" />
                </label>
              </div>
              <button type="submit" className="button button-primary" disabled={isCreatingProduct || categories.length === 0}>
                {isCreatingProduct ? 'Saving…' : 'Create draft product'}
              </button>
            </form>
          </section>
        )}

        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Catalogue SKUs</p>
              <h2>Products &amp; variants ({products.length})</h2>
            </div>
          </div>

          {productsQuery.isLoading && <div className="dl-notice">Loading products…</div>}
          {productsQuery.isError && <p className="form-feedback error" role="alert">{errMsg(productsQuery.error)}</p>}
          {!productsQuery.isLoading && !productsQuery.isError && products.length === 0 && (
            <p className="empty-state">No products created yet.</p>
          )}

          <div className="mfg-order-stack">
            {products.map((product) => (
              <article className="mfg-order-card" key={product.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong>{product.name}</strong>
                      <span className="dl-badge dl-badge-neutral">{product.category.name}</span>
                      <span className={`business-status ${badgeClassForStatus(product.status)}`}>
                        {product.status}
                      </span>
                    </div>
                    <p className="mfg-order-customer">{product.brandName} · {product.description}</p>
                  </div>
                  {canEdit && (
                    <div className="mfg-quick-actions">
                      {product.status !== 'published' && (
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={busyActionId === product.id}
                          onClick={() => void handleProductStatus(product, 'published')}
                        >
                          Publish
                        </button>
                      )}
                      {product.status === 'published' && (
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          disabled={busyActionId === product.id}
                          onClick={() => void handleProductStatus(product, 'draft')}
                        >
                          Unpublish
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        onClick={() => setExpandedProductId(expandedProductId === product.id ? null : product.id)}
                      >
                        {expandedProductId === product.id ? 'Hide variants' : `Manage variants (${product.variants.length})`}
                      </button>
                    </div>
                  )}
                </div>

                {product.variants.length > 0 && (
                  <div className="dl-table-wrap">
                    <table className="dl-table">
                      <thead>
                        <tr>
                          <th>SKU &amp; Variant</th>
                          <th>MOQ / Step</th>
                          <th>Price tiers</th>
                          <th>Available stock</th>
                          <th>Unit availability</th>
                        </tr>
                      </thead>
                      <tbody>
                        {product.variants.map((v) => (
                          <tr key={v.id}>
                            <td>
                              <strong>{v.displayName}</strong>
                              <div className="workspace-muted">{v.sku} · {v.saleUnit}</div>
                            </td>
                            <td className="tabular-nums">
                              MOQ {v.moq}{v.quantityIncrement ? ` (+${v.quantityIncrement})` : ''}
                            </td>
                            <td>
                              <div className="mfg-tier-list">
                                {v.priceTiers.map((t) => (
                                  <span className="mfg-tier-pill tabular-nums" key={t.id}>
                                    {t.minQuantity}+ @ {formatInrPaise(t.unitPricePaise)}
                                  </span>
                                ))}
                                {canEdit && (
                                  <button
                                    type="button"
                                    className="inline-link"
                                    onClick={() => {
                                      setEditingVariant(v);
                                      setTierDraft(
                                        v.priceTiers.length
                                          ? v.priceTiers.map((t) => `${t.minQuantity}:${(t.unitPricePaise / 100).toFixed(2)}`).join('\n')
                                          : `${v.moq}:50.00`,
                                      );
                                    }}
                                  >
                                    Edit tiers
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="tabular-nums">
                              {v.stockSummary?.totalAvailable ?? 0} avail / {v.stockSummary?.totalReserved ?? 0} res
                            </td>
                            <td>
                              <div className="mfg-tier-list">
                                {units.map((u) => {
                                  const active = v.unitAvailabilities.some((ua) => ua.productionUnitId === u.id && ua.isAvailable);
                                  return canEdit ? (
                                    <button
                                      key={u.id}
                                      type="button"
                                      className={`mfg-filter-chip ${active ? 'active' : ''}`}
                                      disabled={busyActionId === v.id}
                                      onClick={() => void toggleUnitAvailability(v, u.id)}
                                    >
                                      {u.name}: {active ? 'On' : 'Off'}
                                    </button>
                                  ) : (
                                    <span key={u.id} className="dl-badge dl-badge-neutral">
                                      {u.name}: {active ? 'On' : 'Off'}
                                    </span>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {canEdit && expandedProductId === product.id && (
                  <form className="workspace-form mfg-spaced-notice" onSubmit={(e) => void handleAddVariant(e, product.id)}>
                    <p className="eyebrow eyebrow-dark">Add new SKU variant</p>
                    <div className="mfg-receipt-grid">
                      <label className="form-field">
                        <span>SKU</span>
                        <input name="sku" required placeholder="MILK-1L-CRATE" />
                      </label>
                      <label className="form-field">
                        <span>Variant name</span>
                        <input name="displayName" required placeholder="1L Pouch Crate (12u)" />
                      </label>
                      <label className="form-field">
                        <span>Sale unit</span>
                        <input name="saleUnit" required placeholder="crate" />
                      </label>
                      <label className="form-field">
                        <span>MOQ</span>
                        <input name="moq" type="number" min="1" defaultValue="10" required />
                      </label>
                      <label className="form-field">
                        <span>Step increment (optional)</span>
                        <input name="quantityIncrement" type="number" min="1" placeholder="5" />
                      </label>
                      <label className="form-field">
                        <span>Base unit price (₹ at MOQ)</span>
                        <input name="initialPriceRs" type="number" step="0.01" min="0.01" required placeholder="54.00" />
                      </label>
                    </div>
                    <div>
                      <button type="submit" className="button button-secondary button-sm" disabled={busyActionId === product.id}>
                        {busyActionId === product.id ? 'Adding…' : 'Save variant'}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            ))}
          </div>
        </section>
      </div>

      {editingVariant && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="tier-modal-title">
            <p className="eyebrow eyebrow-dark">Wholesale pricing</p>
            <h2 id="tier-modal-title">Edit tiers for {editingVariant.sku} (MOQ {editingVariant.moq})</h2>
            <p className="workspace-muted">One tier per line as <code>minQty:priceInRupees</code> (lowest tier must be ≤ MOQ).</p>
            <form className="workspace-form" onSubmit={saveTiers}>
              <label className="form-field">
                <span>Price tiers</span>
                <textarea rows={4} value={tierDraft} onChange={(e) => setTierDraft(e.target.value)} required />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setEditingVariant(null)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={busyActionId === editingVariant.id}>
                  Save price tiers
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   3. Live Manufacturer Inventory, Receipts, Adjustments & Ledger
   ========================================================================== */
export function LiveManufacturerInventoryPanel({
  session,
  units,
}: {
  session: AuthSession;
  units: LocationItem[];
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const [unitFilter, setUnitFilter] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isReceiving, setIsReceiving] = useState(false);
  const [adjustingBatchId, setAdjustingBatchId] = useState<string | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  const inventoryQuery = useQuery({
    queryKey: ['live-inventory', unitFilter],
    queryFn: () => liveApi.listInventory(session.accessToken, unitFilter || undefined),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const movementsQuery = useQuery({
    queryKey: ['live-inventory-movements', unitFilter],
    queryFn: () => liveApi.listInventoryMovements(session.accessToken, unitFilter || undefined),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const productsQuery = useQuery({
    queryKey: ['live-mfg-products'],
    queryFn: () => liveApi.listProducts(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const allVariants = (productsQuery.data ?? []).flatMap((p) =>
    p.variants.map((v) => ({ ...v, productName: p.name, category: p.category })),
  );
  const activeVariant = allVariants.find((v) => v.id === selectedVariantId) ?? allVariants[0];

  async function invalidateStock() {
    await queryClient.invalidateQueries({ queryKey: ['live-inventory'] });
    await queryClient.invalidateQueries({ queryKey: ['live-inventory-movements'] });
    await queryClient.invalidateQueries({ queryKey: ['live-mfg-products'] });
    await queryClient.invalidateQueries({ queryKey: ['live-mfg-dashboard'] });
  }

  async function handleReceive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeVariant) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setIsReceiving(true);
    setFeedback(null);
    try {
      await liveApi.receiveStock(session.accessToken, {
        productionUnitId: String(data.get('productionUnitId') ?? ''),
        variantId: activeVariant.id,
        quantity: Number(data.get('quantity')),
        reason: String(data.get('reason') ?? '').trim() || 'Production receipt',
        lotCode: activeVariant.category.tracksBatches ? String(data.get('lotCode') ?? '').trim() : null,
        manufacturingDate: String(data.get('manufacturingDate') ?? '').trim() || null,
        expiryDate: activeVariant.category.tracksExpiry ? String(data.get('expiryDate') ?? '').trim() : null,
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Stock receipt recorded in FEFO ledger.' });
      await invalidateStock();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsReceiving(false);
    }
  }

  async function handleAdjust(event: FormEvent, batchId: string) {
    event.preventDefault();
    setFeedback(null);
    try {
      await liveApi.adjustStock(session.accessToken, {
        batchId,
        onHandDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
      });
      setAdjustingBatchId(null);
      setAdjustDelta('');
      setAdjustReason('');
      setFeedback({ type: 'success', message: 'Stock adjustment recorded.' });
      await invalidateStock();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    }
  }

  const batches = inventoryQuery.data ?? [];
  const movements = movementsQuery.data ?? [];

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
            <p className="eyebrow eyebrow-dark">Batch-aware stock</p>
            <h2>{isDemoUser ? 'Inventory unit filter' : 'Receive stock into production unit'}</h2>
          </div>
          <label className="ret-sort-control">
            <span>Unit filter</span>
            <select value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)}>
              <option value="">All accessible units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </label>
        </div>

        {isDemoUser ? (
          <div className="review-notice">
            Read-only demo: Recording stock receipts and inventory adjustments is disabled.
          </div>
        ) : (
          <form className="workspace-form" onSubmit={handleReceive}>
          <div className="mfg-receipt-grid">
            <label className="form-field">
              <span>Production unit</span>
              <select name="productionUnitId" required>
                {units.filter((u) => u.status === 'active').map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Product variant</span>
              <select
                value={activeVariant?.id ?? ''}
                onChange={(e) => setSelectedVariantId(e.target.value)}
                required
              >
                {allVariants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.productName} — {v.displayName} ({v.sku})
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Quantity</span>
              <input name="quantity" type="number" min="1" required placeholder="100" />
            </label>
            {activeVariant?.category.tracksBatches && (
              <label className="form-field">
                <span>Lot code (required for {activeVariant.category.name})</span>
                <input name="lotCode" required placeholder="LOT-2612" />
              </label>
            )}
            <label className="form-field">
              <span>Manufacturing date (optional)</span>
              <input name="manufacturingDate" type="date" />
            </label>
            {activeVariant?.category.tracksExpiry && (
              <label className="form-field">
                <span>Expiry date (required for {activeVariant.category.name})</span>
                <input name="expiryDate" type="date" required />
              </label>
            )}
            <label className="form-field">
              <span>Receipt note</span>
              <input name="reason" defaultValue="Morning batch receipt" minLength={2} required />
            </label>
          </div>
          <div>
            <button type="submit" className="button button-primary" disabled={isReceiving || !activeVariant || units.length === 0}>
              {isReceiving ? 'Recording…' : 'Record stock receipt'}
            </button>
          </div>
          </form>
        )}
      </section>

      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">FEFO queue</p>
            <h2>Inventory batches ({batches.length})</h2>
          </div>
        </div>

        {inventoryQuery.isLoading && <div className="dl-notice">Loading batches…</div>}
        {inventoryQuery.isError && <p className="form-feedback error" role="alert">{errMsg(inventoryQuery.error)}</p>}
        {!inventoryQuery.isLoading && !inventoryQuery.isError && batches.length === 0 && (
          <p className="empty-state">No inventory batches recorded yet.</p>
        )}

        {batches.length > 0 && (
          <div className="dl-table-wrap">
            <table className="dl-table">
              <thead>
                <tr>
                  <th>Product / SKU</th>
                  <th>Unit</th>
                  <th>Lot &amp; Expiry</th>
                  <th>On hand / Reserved / Avail</th>
                  {!isDemoUser && <th>Adjustment</th>}
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.variant?.product?.name ?? 'Product'}</strong>
                      <div className="workspace-muted">{b.variant?.displayName} ({b.variant?.sku})</div>
                    </td>
                    <td>{b.productionUnit?.name ?? b.productionUnitId}</td>
                    <td>
                      <div>{b.lotCode ?? 'No lot tracking'}</div>
                      <div className="mfg-lot-cell">
                        <span>{b.expiryDate ?? 'No expiry'}</span>
                        {b.isExpired && <span className="business-status status-rejected">Expired</span>}
                        {!b.isExpired && b.withinAlertLeadTime && (
                          <span className="business-status status-pending">Expiring soon</span>
                        )}
                      </div>
                    </td>
                    <td className="tabular-nums">
                      {b.quantityOnHand} / {b.quantityReserved} res / <strong>{b.quantityAvailable} avail</strong>
                    </td>
                    {!isDemoUser && (
                      <td>
                        {adjustingBatchId === b.id ? (
                          <form className="workspace-form" onSubmit={(e) => void handleAdjust(e, b.id)}>
                            <input
                              type="number"
                              placeholder="+/- delta"
                              value={adjustDelta}
                              onChange={(e) => setAdjustDelta(e.target.value)}
                              required
                            />
                            <input
                              type="text"
                              placeholder="Reason (min 3 chars)"
                              minLength={3}
                              value={adjustReason}
                              onChange={(e) => setAdjustReason(e.target.value)}
                              required
                            />
                            <div className="mfg-quick-actions">
                              <button type="submit" className="button button-primary button-sm">Apply</button>
                              <button type="button" className="button button-ghost button-sm" onClick={() => setAdjustingBatchId(null)}>Cancel</button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="button button-secondary button-sm"
                            onClick={() => {
                              setAdjustingBatchId(b.id);
                              setAdjustDelta('');
                              setAdjustReason('');
                            }}
                          >
                            Adjust
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {movements.length > 0 && (
        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Audit trail</p>
              <h2>Recent stock movements</h2>
            </div>
          </div>
          <div className="dl-table-wrap">
            <table className="dl-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Product / Lot</th>
                  <th>Delta (On-hand / Reserved)</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {movements.slice(0, 20).map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.createdAt).toLocaleString()}</td>
                    <td><span className="dl-badge dl-badge-neutral">{formatEnumLabel(m.movementType)}</span></td>
                    <td>{m.batch?.variant?.sku ?? ''} {m.batch?.lotCode ? `· ${m.batch.lotCode}` : ''}</td>
                    <td className="tabular-nums">{m.onHandDelta >= 0 ? `+${m.onHandDelta}` : m.onHandDelta} / {m.reservedDelta}</td>
                    <td>{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/* ==========================================================================
   4. Live Manufacturer Orders, Dispatch, Delivery & Settings
   ========================================================================== */
export function LiveManufacturerOrdersPanel({
  session,
  section,
  units,
  currentExpiryLeadDays,
}: {
  session: AuthSession;
  section: string;
  units: LocationItem[];
  currentExpiryLeadDays: number | null;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner';
  const canManage = isOwner && !isDemoUser;
  const canFulfill = !isDemoUser;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [allocUnitByOrder, setAllocUnitByOrder] = useState<Record<string, string>>({});
  const [dispatchFormOrder, setDispatchFormOrder] = useState<LiveOrder | null>(null);
  const [dispatchMode, setDispatchMode] = useState<'manufacturer_managed' | 'retailer_pickup' | 'third_party'>('manufacturer_managed');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [bookingRef, setBookingRef] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [pickupNotes, setPickupNotes] = useState('');

  const [reasonModal, setReasonModal] = useState<{
    order: LiveOrder;
    kind: 'reject' | 'exception' | 'approve_cancel' | 'refuse_cancel' | 'deliver' | 'delivery_exception';
    text: string;
    tracking?: string;
  } | null>(null);

  const [invoiceModal, setInvoiceModal] = useState<LiveInvoice | null>(null);
  const [chargeInput, setChargeInput] = useState('');
  const [minOrderInput, setMinOrderInput] = useState('');
  const [conditionsInput, setConditionsInput] = useState('');
  const [leadDaysInput, setLeadDaysInput] = useState(
    currentExpiryLeadDays == null ? '' : String(currentExpiryLeadDays),
  );

  const ordersQuery = useQuery({
    queryKey: ['live-orders'],
    queryFn: () => liveApi.listOrders(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  const settingsQuery = useQuery({
    queryKey: ['live-delivery-settings'],
    queryFn: () => liveApi.getDeliverySettings(session.accessToken),
    enabled: Boolean(session.user.businessId) && section === 'Dispatch',
    retry: false,
  });

  const providersQuery = useQuery({
    queryKey: ['live-delivery-providers'],
    queryFn: () => liveApi.listDeliveryProviders(session.accessToken),
    enabled: section === 'Dispatch',
    retry: false,
  });

  async function refreshOrders() {
    await queryClient.invalidateQueries({ queryKey: ['live-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['live-inventory'] });
    await queryClient.invalidateQueries({ queryKey: ['live-mfg-dashboard'] });
  }

  async function runOrderOp(orderId: string, label: string, fn: () => Promise<unknown>) {
    setBusyOrderId(orderId);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ type: 'success', message: label });
      await refreshOrders();
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyOrderId(null);
    }
  }

  async function saveDeliverySettings(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    try {
      const chargeRs = chargeInput !== '' ? Number(chargeInput) : (settingsQuery.data?.chargePaise ?? 5000) / 100;
      const minRsRaw = minOrderInput !== '' ? minOrderInput : settingsQuery.data?.minimumOrderPaise != null ? String(settingsQuery.data.minimumOrderPaise / 100) : '';
      await liveApi.upsertDeliverySettings(session.accessToken, {
        chargePaise: Math.round(chargeRs * 100),
        minimumOrderPaise: minRsRaw.trim() === '' ? null : Math.round(Number(minRsRaw) * 100),
        conditionsNote: (conditionsInput || settingsQuery.data?.conditionsNote || '').trim() || null,
      });
      setFeedback({ type: 'success', message: 'Delivery settings saved.' });
      await queryClient.invalidateQueries({ queryKey: ['live-delivery-settings'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    }
  }

  async function saveLeadDays(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    try {
      await liveApi.updateExpiryAlert(
        session.accessToken,
        leadDaysInput.trim() === '' ? null : Number(leadDaysInput),
      );
      setFeedback({ type: 'success', message: 'Expiry alert threshold updated.' });
      await queryClient.invalidateQueries({ queryKey: ['business', session.user.businessId] });
      await queryClient.invalidateQueries({ queryKey: ['live-inventory'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    }
  }

  async function submitDispatch(event: FormEvent) {
    event.preventDefault();
    if (!dispatchFormOrder) return;
    await runOrderOp(dispatchFormOrder.id, `Order ${dispatchFormOrder.orderNumber} dispatched.`, async () => {
      await liveApi.dispatchOrder(session.accessToken, dispatchFormOrder.id, {
        mode: dispatchMode,
        personnelName: driverName.trim() || undefined,
        personnelPhone: driverPhone.trim() || undefined,
        partnerName: partnerName.trim() || undefined,
        bookingReference: bookingRef.trim() || undefined,
        trackingReference: trackingRef.trim() || undefined,
        pickupNotes: pickupNotes.trim() || undefined,
      });
      setDispatchFormOrder(null);
      setDriverName('');
      setDriverPhone('');
      setPartnerName('');
      setBookingRef('');
      setTrackingRef('');
      setPickupNotes('');
    });
  }

  async function submitReasonModal(event: FormEvent) {
    event.preventDefault();
    if (!reasonModal) return;
    const { order, kind, text, tracking } = reasonModal;
    await runOrderOp(order.id, `Updated ${order.orderNumber}.`, async () => {
      if (kind === 'reject') await liveApi.rejectOrder(session.accessToken, order.id, text);
      if (kind === 'exception') await liveApi.recordOrderException(session.accessToken, order.id, text);
      if (kind === 'approve_cancel') await liveApi.decideCancellation(session.accessToken, order.id, true, text);
      if (kind === 'refuse_cancel') await liveApi.decideCancellation(session.accessToken, order.id, false, text);
      if (kind === 'deliver') {
        await liveApi.recordDeliveryEvent(session.accessToken, order.id, {
          status: 'delivered',
          proofOfDeliveryNote: text,
          trackingReference: tracking?.trim() || undefined,
        });
      }
      if (kind === 'delivery_exception') {
        await liveApi.recordDeliveryEvent(session.accessToken, order.id, {
          status: 'exception',
          note: text,
        });
      }
      setReasonModal(null);
    });
  }

  const allOrders = ordersQuery.data ?? [];
  const filtered = allOrders.filter((order) => {
    if (section === 'Dispatch' && !['accepted', 'reserved', 'processing'].includes(order.status)) return false;
    if (section === 'Deliveries' && !['dispatched', 'completed'].includes(order.status)) return false;
    if (section === 'Orders' && statusFilter !== 'all' && order.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      order.orderNumber.toLowerCase().includes(q) ||
      order.retailerBusiness.displayName.toLowerCase().includes(q) ||
      order.retailerBranch.name.toLowerCase().includes(q)
    );
  });

  const providers: LiveDeliveryProvider[] = providersQuery.data ?? [];

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Accepting orders, allocating stock, dispatching deliveries, and updating delivery settings are disabled. Invoices remain downloadable.
        </div>
      )}

      {canManage && section === 'Dispatch' && (
        <div className="mfg-two-col-layout">
          <section className="workspace-card">
            <p className="eyebrow eyebrow-dark">Checkout terms</p>
            <h2>Delivery settings</h2>
            <p className="workspace-muted">
              Current: {settingsQuery.data ? `${formatInrPaise(settingsQuery.data.chargePaise)} charge` : 'Not configured yet (required before buyer checkout)'}
            </p>
            <form className="workspace-form" onSubmit={saveDeliverySettings}>
              <div className="workspace-form-grid">
                <label className="form-field">
                  <span>Flat delivery charge (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder={settingsQuery.data ? String(settingsQuery.data.chargePaise / 100) : '50'}
                    value={chargeInput}
                    onChange={(e) => setChargeInput(e.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Minimum order (₹, optional)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder={settingsQuery.data?.minimumOrderPaise != null ? String(settingsQuery.data.minimumOrderPaise / 100) : '1000'}
                    value={minOrderInput}
                    onChange={(e) => setMinOrderInput(e.target.value)}
                  />
                </label>
              </div>
              <label className="form-field">
                <span>Conditions note</span>
                <input
                  placeholder={settingsQuery.data?.conditionsNote ?? 'Chilled-van delivery terms'}
                  value={conditionsInput}
                  onChange={(e) => setConditionsInput(e.target.value)}
                />
              </label>
              <button type="submit" className="button button-secondary button-sm">Save delivery settings</button>
            </form>
          </section>

          <section className="workspace-card">
            <p className="eyebrow eyebrow-dark">FEFO alerts</p>
            <h2>Expiry alert lead days</h2>
            <form className="workspace-form" onSubmit={saveLeadDays}>
              <label className="form-field">
                <span>Alert threshold (days before expiry)</span>
                <input
                  type="number"
                  min="0"
                  max="3650"
                  value={leadDaysInput}
                  onChange={(e) => setLeadDaysInput(e.target.value)}
                  placeholder="5"
                />
              </label>
              <button type="submit" className="button button-secondary button-sm">Save alert threshold</button>
            </form>
          </section>
        </div>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">Live fulfilment</p>
            <h2>{section} ({filtered.length})</h2>
          </div>
        </div>

        <div className="mfg-filter-bar">
          <input
            type="search"
            className="mfg-search-input"
            placeholder="Search order #, retailer, or branch…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {section === 'Orders' && (
            <div className="mfg-chip-group">
              {['all', 'submitted', 'accepted', 'reserved', 'processing', 'dispatched', 'cancellation_requested', 'completed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`mfg-filter-chip ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {formatEnumLabel(st)}
                </button>
              ))}
            </div>
          )}
        </div>

        {ordersQuery.isLoading && <div className="dl-notice">Loading orders…</div>}
        {ordersQuery.isError && <p className="form-feedback error" role="alert">{errMsg(ordersQuery.error)}</p>}
        {!ordersQuery.isLoading && !ordersQuery.isError && filtered.length === 0 && (
          <p className="empty-state">No orders match the current view.</p>
        )}

        <div className="mfg-order-stack">
          {filtered.map((order) => {
            const activeUnits = units.filter((u) => u.status === 'active');
            const chosenUnit = allocUnitByOrder[order.id] ?? activeUnits[0]?.id ?? '';
            const isBusy = busyOrderId === order.id;

            return (
              <article className="mfg-order-card" key={order.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong className="tabular-nums">{order.orderNumber}</strong>
                      <span className={`business-status ${badgeClassForStatus(order.status)}`}>
                        {formatEnumLabel(order.status)}
                      </span>
                      {order.payment && (
                        <span className={`business-status ${badgeClassForStatus(order.payment.status)}`}>
                          {formatEnumLabel(order.payment.method)}: {formatEnumLabel(order.payment.status)}
                        </span>
                      )}
                      {order.delivery && (
                        <span className={`business-status ${badgeClassForStatus(order.delivery.status)}`}>
                          Delivery: {formatEnumLabel(order.delivery.status)}
                        </span>
                      )}
                    </div>
                    <p className="mfg-order-customer">
                      {order.retailerBusiness.displayName} → {order.retailerBranch.name}
                      {order.productionUnit ? ` · Unit: ${order.productionUnit.name}` : ''}
                    </p>
                  </div>
                  <div className="mfg-order-total-box">
                    <span>Order total</span>
                    <strong className="tabular-nums">{formatInrPaise(order.totalPaise)}</strong>
                  </div>
                </div>

                <div className="mfg-order-items">
                  {order.items.map((item) => (
                    <div className="mfg-order-item-row" key={item.id}>
                      <span>{item.productName} ({item.variantName}) × {item.quantity} {item.saleUnit}</span>
                      <strong className="tabular-nums">{formatInrPaise(item.lineTotalPaise)}</strong>
                    </div>
                  ))}
                </div>

                {order.delivery && (
                  <div className="ret-timeline-wrap">
                    <div className="ret-branch-preview">
                      <strong>
                        Dispatch mode: {formatEnumLabel(order.delivery.mode)}
                        {order.delivery.trackingReference ? ` · Ref: ${order.delivery.trackingReference}` : ''}
                      </strong>
                      {(order.delivery.personnelName || order.delivery.personnelPhone) && (
                        <span>
                          Driver: {[order.delivery.personnelName, order.delivery.personnelPhone].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {(order.delivery.partnerName || order.delivery.bookingReference) && (
                        <span>
                          Carrier: {[order.delivery.partnerName, order.delivery.bookingReference ? `Booking ${order.delivery.bookingReference}` : null].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {order.delivery.pickupNotes && (
                        <span>Pickup notes: {order.delivery.pickupNotes}</span>
                      )}
                      {order.delivery.proofOfDeliveryNote && (
                        <span>POD: {order.delivery.proofOfDeliveryNote}</span>
                      )}
                    </div>
                    {order.delivery.events.length > 0 && (
                      <div className="mfg-spaced-notice">
                        <p className="ret-timeline-heading">Delivery events</p>
                        <div className="ret-timeline">
                          {order.delivery.events.map((ev) => (
                            <div className="ret-timeline-dot" key={ev.id}>
                              <strong>{formatEnumLabel(ev.toStatus)}</strong>
                              <span>
                                {ev.note ?? 'Status updated'} · {new Date(ev.createdAt).toLocaleString()}
                              </span>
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
                    {canManage && order.status === 'submitted' && (
                      <>
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runOrderOp(order.id, `Accepted ${order.orderNumber}.`, () =>
                              liveApi.acceptOrder(session.accessToken, order.id),
                            )
                          }
                        >
                          Accept &amp; Issue Invoice
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          disabled={isBusy}
                          onClick={() => setReasonModal({ order, kind: 'reject', text: '' })}
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {canManage && order.status === 'accepted' && (
                      <>
                        <select
                          aria-label="Production unit for allocation"
                          value={chosenUnit}
                          onChange={(e) => setAllocUnitByOrder((prev) => ({ ...prev, [order.id]: e.target.value }))}
                        >
                          {activeUnits.map((u) => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={isBusy || !chosenUnit}
                          onClick={() =>
                            void runOrderOp(order.id, `Allocated FEFO stock for ${order.orderNumber}.`, () =>
                              liveApi.allocateOrder(session.accessToken, order.id, chosenUnit),
                            )
                          }
                        >
                          Allocate FEFO
                        </button>
                      </>
                    )}

                    {canFulfill && order.status === 'reserved' && (
                      <button
                        type="button"
                        className="button button-primary button-sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runOrderOp(order.id, `Started processing ${order.orderNumber}.`, () =>
                            liveApi.startProcessing(session.accessToken, order.id),
                          )
                        }
                      >
                        Start processing
                      </button>
                    )}

                    {canManage && order.status === 'processing' && (
                      <button
                        type="button"
                        className="button button-primary button-sm"
                        disabled={isBusy}
                        onClick={() => {
                          setDispatchFormOrder(order);
                          setDispatchMode('manufacturer_managed');
                        }}
                      >
                        Dispatch order
                      </button>
                    )}

                    {canFulfill && order.status === 'dispatched' && order.delivery?.status === 'assigned' && (
                      <button
                        type="button"
                        className="button button-secondary button-sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runOrderOp(order.id, `${order.orderNumber} marked in transit.`, () =>
                            liveApi.recordDeliveryEvent(session.accessToken, order.id, { status: 'in_transit' }),
                          )
                        }
                      >
                        Mark in transit
                      </button>
                    )}

                    {canFulfill && order.status === 'dispatched' &&
                      (order.delivery?.status === 'assigned' || order.delivery?.status === 'in_transit') && (
                        <>
                          <button
                            type="button"
                            className="button button-primary button-sm"
                            disabled={isBusy}
                            onClick={() => setReasonModal({ order, kind: 'deliver', text: '', tracking: order.delivery?.trackingReference ?? '' })}
                          >
                            Mark delivered (POD)
                          </button>
                          <button
                            type="button"
                            className="button button-ghost button-sm"
                            disabled={isBusy}
                            onClick={() => setReasonModal({ order, kind: 'delivery_exception', text: '' })}
                          >
                            Delivery issue
                          </button>
                        </>
                    )}

                    {canFulfill && order.status === 'dispatched' && order.delivery?.status === 'delivered' && (
                      <button
                        type="button"
                        className="button button-primary button-sm"
                        disabled={isBusy}
                        onClick={() =>
                          void runOrderOp(order.id, `Order ${order.orderNumber} completed.`, () =>
                            liveApi.completeOrder(session.accessToken, order.id),
                          )
                        }
                      >
                        Complete order
                      </button>
                    )}

                    {canManage &&
                      ((order.payment?.method === 'pay_on_delivery' &&
                        order.payment.status === 'due_on_delivery' &&
                        order.delivery?.status === 'delivered') ||
                        (order.payment?.method === 'business_credit' && order.payment.status === 'on_credit')) && (
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runOrderOp(order.id, `Payment settled for ${order.orderNumber}.`, () =>
                              liveApi.settlePayment(session.accessToken, order.id),
                            )
                          }
                        >
                          Settle payment
                        </button>
                    )}

                    {canManage && order.status === 'cancellation_requested' && (
                      <>
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={isBusy}
                          onClick={() => setReasonModal({ order, kind: 'approve_cancel', text: '' })}
                        >
                          Approve cancel
                        </button>
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          disabled={isBusy}
                          onClick={() => setReasonModal({ order, kind: 'refuse_cancel', text: '' })}
                        >
                          Refuse cancel
                        </button>
                      </>
                    )}

                    {canFulfill && ['reserved', 'processing', 'dispatched'].includes(order.status) && (
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        disabled={isBusy}
                        onClick={() => setReasonModal({ order, kind: 'exception', text: '' })}
                      >
                        Order exception
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {dispatchFormOrder && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="dispatch-modal-title">
            <p className="eyebrow eyebrow-dark">Dispatch booking</p>
            <h2 id="dispatch-modal-title">Dispatch {dispatchFormOrder.orderNumber}</h2>
            <form className="workspace-form" onSubmit={submitDispatch}>
              <label className="form-field">
                <span>Delivery mode</span>
                <select
                  value={dispatchMode}
                  onChange={(e) => setDispatchMode(e.target.value as typeof dispatchMode)}
                >
                  {(providers.length
                    ? providers
                    : [
                        { mode: 'manufacturer_managed', displayName: 'Manufacturer-managed fleet' },
                        { mode: 'retailer_pickup', displayName: 'Retailer self-pickup' },
                        { mode: 'third_party', displayName: 'Third-party carrier (Manual MVP booking)' },
                      ]
                  ).map((p) => (
                    <option key={p.mode} value={p.mode}>{p.displayName}</option>
                  ))}
                </select>
              </label>

              {dispatchMode === 'manufacturer_managed' && (
                <div className="workspace-form-grid">
                  <label className="form-field">
                    <span>Driver / personnel name</span>
                    <input value={driverName} onChange={(e) => setDriverName(e.target.value)} required minLength={2} />
                  </label>
                  <label className="form-field">
                    <span>Driver phone</span>
                    <input value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} required minLength={6} />
                  </label>
                </div>
              )}

              {dispatchMode === 'third_party' && (
                <>
                  <label className="form-field">
                    <span>Carrier partner name (e.g. Porter, Rapido)</span>
                    <input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} required minLength={2} />
                  </label>
                  <div className="workspace-form-grid">
                    <label className="form-field">
                      <span>Booking reference</span>
                      <input value={bookingRef} onChange={(e) => setBookingRef(e.target.value)} />
                    </label>
                    <label className="form-field">
                      <span>Tracking reference</span>
                      <input value={trackingRef} onChange={(e) => setTrackingRef(e.target.value)} />
                    </label>
                  </div>
                </>
              )}

              {dispatchMode === 'retailer_pickup' && (
                <label className="form-field">
                  <span>Pickup instructions (optional)</span>
                  <input value={pickupNotes} onChange={(e) => setPickupNotes(e.target.value)} />
                </label>
              )}

              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setDispatchFormOrder(null)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={busyOrderId === dispatchFormOrder.id}>
                  Confirm dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reasonModal && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="reason-modal-title">
            <p className="eyebrow eyebrow-dark">Confirm action</p>
            <h2 id="reason-modal-title">{reasonModal.order.orderNumber}</h2>
            <form className="workspace-form" onSubmit={submitReasonModal}>
              <label className="form-field">
                <span>
                  {reasonModal.kind === 'deliver' ? 'Proof of delivery note (required)' : 'Reason / note (min 3 characters)'}
                </span>
                <textarea
                  rows={3}
                  required
                  minLength={reasonModal.kind === 'deliver' ? 2 : 3}
                  value={reasonModal.text}
                  onChange={(e) => setReasonModal((c) => (c ? { ...c, text: e.target.value } : null))}
                />
              </label>
              {reasonModal.kind === 'deliver' && (
                <label className="form-field">
                  <span>Tracking reference (optional)</span>
                  <input
                    value={reasonModal.tracking ?? ''}
                    onChange={(e) => setReasonModal((c) => (c ? { ...c, tracking: e.target.value } : null))}
                  />
                </label>
              )}
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setReasonModal(null)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={busyOrderId === reasonModal.order.id}>
                  Submit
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
   5. Live Manufacturer Credit Approvals Panel
   ========================================================================== */
export function LiveManufacturerCreditPanel({
  session,
  businessStatus,
}: {
  session: AuthSession;
  businessStatus?: string;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner';
  const canManage = isOwner && !isDemoUser;
  const isBusinessApproved = !businessStatus || businessStatus === 'approved';
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const creditQuery = useQuery({
    queryKey: ['live-credit-approvals'],
    queryFn: () => liveApi.listCreditApprovals(session.accessToken),
    enabled: isOwner && Boolean(session.user.businessId),
    retry: false,
  });

  const ordersQuery = useQuery({
    queryKey: ['live-orders', 'credit-retailers'],
    queryFn: () => liveApi.listOrders(session.accessToken),
    enabled: isOwner && Boolean(session.user.businessId),
    retry: false,
  });

  const knownRetailers = Array.from(
    new Map(
      (ordersQuery.data ?? []).map((o) => [o.retailerBusiness.id, o.retailerBusiness]),
    ).values(),
  );

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const selectedFromDropdown = String(data.get('knownRetailerId') ?? '').trim();
    const manualId = String(data.get('manualRetailerId') ?? '').trim();
    const retailerBusinessId = manualId || selectedFromDropdown;
    if (!retailerBusinessId) {
      setFeedback({ type: 'error', message: 'Select a retailer from past orders or enter a retailer Business ID.' });
      return;
    }

    const limitRaw = String(data.get('creditLimitRs') ?? '').trim();
    const daysRaw = String(data.get('paymentTermDays') ?? '').trim();
    setIsSaving(true);
    setFeedback(null);
    try {
      await liveApi.createCreditApproval(session.accessToken, {
        retailerBusinessId,
        termsText: String(data.get('termsText') ?? '').trim(),
        creditLimitPaise: limitRaw ? Math.round(Number(limitRaw) * 100) : null,
        paymentTermDays: daysRaw ? Number(daysRaw) : null,
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Business credit approval saved.' });
      await queryClient.invalidateQueries({ queryKey: ['live-credit-approvals'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleStatus(id: string, current: 'approved' | 'revoked') {
    setFeedback(null);
    try {
      await liveApi.updateCreditApproval(session.accessToken, id, {
        status: current === 'approved' ? 'revoked' : 'approved',
      });
      await queryClient.invalidateQueries({ queryKey: ['live-credit-approvals'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    }
  }

  if (!isOwner) {
    return (
      <div className="workspace-content">
        <div className="dl-notice">Only the manufacturer owner can approve or revoke retailer business credit.</div>
      </div>
    );
  }

  if (!session.user.businessId) {
    return (
      <div className="workspace-content">
        <div className="review-notice">Create and link your manufacturer business profile before managing retailer credit lines.</div>
      </div>
    );
  }

  const approvals = creditQuery.data ?? [];

  return (
    <div className="workspace-content">
      {!isBusinessApproved && (
        <div className={businessStatus === 'pending_review' ? 'review-notice' : 'form-feedback error'}>
          {businessStatus === 'pending_review'
            ? 'Your manufacturer business is pending administrator approval. Credit approvals for retailers can be created only after your business is approved.'
            : `Your manufacturer business status is ${formatEnumLabel(businessStatus ?? '')}. Only approved manufacturer businesses can extend retailer credit.`}
        </div>
      )}
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Creating or revoking retailer credit approvals is disabled.
        </div>
      )}

      <div className="mfg-two-col-layout">
        {canManage && (
          <section className="workspace-card mfg-sticky-card">
            <p className="eyebrow eyebrow-dark">B2B Credit</p>
            <h2>Approve retailer credit</h2>
            <form className="workspace-form" onSubmit={handleSave}>
              {knownRetailers.length > 0 && (
                <label className="form-field">
                  <span>Retailer from orders</span>
                  <select name="knownRetailerId" defaultValue="">
                    <option value="">Select retailer…</option>
                    {knownRetailers.map((r) => (
                      <option key={r.id} value={r.id}>{r.displayName}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="form-field">
                <span>Or retailer Business ID</span>
                <input name="manualRetailerId" placeholder="UUID of approved retailer" />
              </label>
              <div className="workspace-form-grid">
                <label className="form-field">
                  <span>Credit limit (₹)</span>
                  <input name="creditLimitRs" type="number" min="0" placeholder="50000" />
                </label>
                <label className="form-field">
                  <span>Payment term (days)</span>
                  <input name="paymentTermDays" type="number" min="1" placeholder="14" />
                </label>
              </div>
              <label className="form-field">
                <span>Credit terms</span>
                <input name="termsText" minLength={3} required placeholder="14-day simulated business credit" />
              </label>
              <button type="submit" className="button button-primary" disabled={isSaving || !isBusinessApproved}>
                {isSaving ? 'Saving…' : !isBusinessApproved ? 'Requires business approval' : 'Save credit approval'}
              </button>
            </form>
          </section>
        )}

        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Approved lines</p>
              <h2>Retailer credit ledger ({approvals.length})</h2>
            </div>
          </div>

          {creditQuery.isLoading && <div className="dl-notice">Loading credit approvals…</div>}
          {creditQuery.isError && <p className="form-feedback error" role="alert">{errMsg(creditQuery.error)}</p>}
          {!creditQuery.isLoading && !creditQuery.isError && approvals.length === 0 && (
            <p className="empty-state">No retailer credit lines configured yet.</p>
          )}

          <div className="mfg-order-stack">
            {approvals.map((row) => (
              <article className="mfg-order-card" key={row.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong>{row.retailerBusiness?.displayName ?? row.retailerBusinessId}</strong>
                      <span className={`business-status ${badgeClassForStatus(row.status)}`}>{row.status}</span>
                    </div>
                    <p className="mfg-order-customer">{row.termsText}</p>
                    <p className="workspace-muted tabular-nums">
                      Outstanding: {formatInrPaise(row.outstandingPaise)}
                      {row.creditLimitPaise != null ? ` · Limit: ${formatInrPaise(row.creditLimitPaise)}` : ''}
                      {row.paymentTermDays != null ? ` · Net ${row.paymentTermDays}d` : ''}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      onClick={() => void toggleStatus(row.id, row.status)}
                    >
                      {row.status === 'approved' ? 'Revoke' : 'Re-approve'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
