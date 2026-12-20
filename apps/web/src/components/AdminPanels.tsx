import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isDemoRepositoryEnabled, requestApi, signOut, type AuthSession } from '../lib/api';
import {
  badgeClassForStatus,
  formatEnumLabel,
  liveApi,
  type LiveComplianceRecord,
} from '../lib/marketplace-api';
import { LiveComplaintsPanel, LiveNotificationsPanel } from './SharedWorkspacePanels';

type AdminAddress = {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
};

export type AdminBusinessRecord = {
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
  reviewNote?: string | null;
  reviewedAt?: string | null;
  registeredAddress: AdminAddress;
  createdBy?: { id: string; fullName: string; email: string };
  reviewedBy?: { id: string; fullName: string; email: string } | null;
  complianceRecords?: Array<{ id: string; type?: string; status: string; createdAt?: string }>;
};

export type AdminCategoryRecord = {
  id: string;
  name: string;
  slug: string;
  tracksBatches: boolean;
  tracksExpiry: boolean;
  _count?: { products: number };
};

type AdminActivityResponse = {
  businessesByStatus?: Record<string, number>;
  complianceByStatus?: Record<string, number>;
  ordersByStatus?: Record<string, number>;
  openComplaints?: number;
  recentAuditLogs?: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    actor?: { fullName: string; role: string } | null;
    business?: { displayName: string } | null;
  }>;
};

type AdminSection = 'Overview' | 'Business reviews' | 'Compliance' | 'Users' | 'Categories' | 'Complaints' | 'Notifications';
type BusinessAction = 'approve' | 'reject' | 'suspend' | 'reactivate';
type Feedback = { type: 'error' | 'success'; message: string };

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function maskIdentifier(value: string | null | undefined): string {
  if (!value) return 'Not provided';
  const trimmed = value.trim();
  if (trimmed.length <= 4) return trimmed;
  return `${'•'.repeat(Math.max(2, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

export function AdminWorkspacePanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const demoEnabled = isDemoRepositoryEnabled();

  const [activeSection, setActiveSection] = useState<AdminSection>('Overview');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'manufacturer' | 'retailer'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const [selectedBusiness, setSelectedBusiness] = useState<AdminBusinessRecord | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    business: AdminBusinessRecord;
    action: BusinessAction;
    note: string;
  } | null>(null);
  const [isMutatingBusiness, setIsMutatingBusiness] = useState(false);

  const [editingCategory, setEditingCategory] = useState<AdminCategoryRecord | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catBatches, setCatBatches] = useState(true);
  const [catExpiry, setCatExpiry] = useState(true);
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  const [complianceFilter, setComplianceFilter] = useState('');
  const [reviewingCompliance, setReviewingCompliance] = useState<{
    record: LiveComplianceRecord;
    status: 'verified' | 'rejected' | 'expired';
    notes: string;
  } | null>(null);
  const [isReviewingCompliance, setIsReviewingCompliance] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const businessesQuery = useQuery({
    queryKey: ['admin-businesses', statusFilter],
    queryFn: () =>
      requestApi<AdminBusinessRecord[]>(
        `/admin/businesses${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`,
        session.accessToken,
      ),
    retry: false,
  });

  const allBusinessesQuery = useQuery({
    queryKey: ['admin-businesses', ''],
    queryFn: () => requestApi<AdminBusinessRecord[]>('/admin/businesses', session.accessToken),
    enabled: statusFilter !== '',
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => requestApi<AdminCategoryRecord[]>('/admin/categories', session.accessToken),
    retry: false,
  });

  const activityQuery = useQuery({
    queryKey: ['admin-activity'],
    queryFn: () => requestApi<AdminActivityResponse>('/admin/activity', session.accessToken),
    enabled: !demoEnabled,
    retry: false,
  });

  const businessDetailQuery = useQuery({
    queryKey: ['admin-business-detail', selectedBusiness?.id],
    queryFn: () => requestApi<AdminBusinessRecord>(`/admin/businesses/${selectedBusiness?.id}`, session.accessToken),
    enabled: Boolean(selectedBusiness?.id) && !demoEnabled,
    retry: false,
  });

  const adminComplianceQuery = useQuery({
    queryKey: ['admin-compliance', complianceFilter],
    queryFn: () => liveApi.adminListCompliance(session.accessToken, complianceFilter || undefined),
    enabled: !demoEnabled && (activeSection === 'Compliance' || activeSection === 'Overview'),
    retry: false,
  });

  const adminUsersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => liveApi.adminListUsers(session.accessToken),
    enabled: !demoEnabled && activeSection === 'Users',
    retry: false,
  });

  const unreadQuery = useQuery({
    queryKey: ['live-notifications-unread'],
    queryFn: () => liveApi.getUnreadNotificationCount(session.accessToken),
    enabled: !demoEnabled,
    retry: false,
  });

  const allBusinesses = (statusFilter === '' ? businessesQuery.data : allBusinessesQuery.data) ?? [];
  const categories = categoriesQuery.data ?? [];

  const pendingCount = allBusinesses.filter((b) => b.status === 'pending_review').length;
  const approvedCount = allBusinesses.filter((b) => b.status === 'approved').length;
  const suspendedOrRejectedCount = allBusinesses.filter(
    (b) => b.status === 'suspended' || b.status === 'rejected',
  ).length;

  const filteredBusinesses = (businessesQuery.data ?? []).filter((business) => {
    if (typeFilter !== 'all' && business.type !== typeFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      business.displayName.toLowerCase().includes(q) ||
      business.legalName.toLowerCase().includes(q) ||
      business.registeredAddress.city.toLowerCase().includes(q) ||
      business.registeredAddress.state.toLowerCase().includes(q)
    );
  });

  async function executeBusinessAction(
    business: AdminBusinessRecord,
    action: BusinessAction,
    reviewNote: string,
  ) {
    setFeedback(null);
    setIsMutatingBusiness(true);
    try {
      const updated = await requestApi<AdminBusinessRecord>(
        `/admin/businesses/${business.id}/${action}`,
        session.accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ reviewNote: reviewNote.trim() }),
        },
      );
      setFeedback({
        type: 'success',
        message: `${business.displayName} was ${action === 'reactivate' ? 'reactivated' : `${action}d`}.`,
      });
      if (selectedBusiness?.id === business.id) {
        setSelectedBusiness({ ...business, ...updated });
      }
      setPendingAction(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-businesses'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-activity'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    } finally {
      setIsMutatingBusiness(false);
    }
  }

  function requestBusinessAction(business: AdminBusinessRecord, action: BusinessAction) {
    const defaultNote =
      action === 'approve' || action === 'reactivate'
        ? 'Reviewed by the platform administrator.'
        : `Business ${action}d after review.`;

    if (action === 'reject' || action === 'suspend') {
      setPendingAction({ business, action, note: defaultNote });
      return;
    }

    void executeBusinessAction(business, action, defaultNote);
  }

  function startCreateCategory() {
    setEditingCategory(null);
    setCatName('');
    setCatSlug('');
    setCatBatches(true);
    setCatExpiry(true);
  }

  function startEditCategory(category: AdminCategoryRecord) {
    setEditingCategory(category);
    setCatName(category.name);
    setCatSlug(category.slug);
    setCatBatches(category.tracksBatches);
    setCatExpiry(category.tracksExpiry);
  }

  async function handleSaveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsSavingCategory(true);
    try {
      const payload = {
        name: catName.trim(),
        slug: catSlug.trim().toLowerCase(),
        tracksBatches: catBatches,
        tracksExpiry: catBatches ? catExpiry : false,
      };
      if (editingCategory) {
        await requestApi<AdminCategoryRecord>(`/admin/categories/${editingCategory.id}`, session.accessToken, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: `Category "${payload.name}" updated.` });
      } else {
        await requestApi<AdminCategoryRecord>('/admin/categories', session.accessToken, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: `Category "${payload.name}" created.` });
      }
      startCreateCategory();
      await queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    } catch (error) {
      setFeedback({ type: 'error', message: formatError(error) });
    } finally {
      setIsSavingCategory(false);
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await signOut();
      queryClient.clear();
      window.location.assign('/');
    } finally {
      setIsSigningOut(false);
    }
  }

  const detailBusiness = businessDetailQuery.data ?? selectedBusiness;

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <span className="workspace-brand-copy">
            <small>Platform administration</small>
            <strong>DairyLink</strong>
          </span>
        </a>

        <div className="staff-sidebar-badge">
          <span>Platform Admin Console</span>
        </div>

        <nav className="workspace-nav" aria-label="Administrator navigation">
          <button
            type="button"
            className={`workspace-nav-item ${activeSection === 'Overview' ? 'active' : ''}`}
            aria-current={activeSection === 'Overview' ? 'page' : undefined}
            onClick={() => setActiveSection('Overview')}
          >
            <svg className="workspace-nav-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="3" y="3" width="6" height="6" rx="1.5" />
              <rect x="11" y="3" width="6" height="6" rx="1.5" />
              <rect x="3" y="11" width="6" height="6" rx="1.5" />
              <rect x="11" y="11" width="6" height="6" rx="1.5" />
            </svg>
            <span className="workspace-nav-label">Overview</span>
          </button>

          <button
            type="button"
            className={`workspace-nav-item ${activeSection === 'Business reviews' ? 'active' : ''}`}
            aria-current={activeSection === 'Business reviews' ? 'page' : undefined}
            onClick={() => setActiveSection('Business reviews')}
          >
            <svg className="workspace-nav-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M10 2.5 16 5v4.5c0 4-2.5 6.8-6 8-3.5-1.2-6-4-6-8V5l6-2.5Z" strokeLinejoin="round" />
              <path d="m7.5 10 1.8 1.8 3.4-3.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="workspace-nav-label">Business reviews</span>
            {pendingCount > 0 && <span className="admin-nav-count tabular-nums">{pendingCount}</span>}
          </button>

          <button
            type="button"
            className={`workspace-nav-item ${activeSection === 'Categories' ? 'active' : ''}`}
            aria-current={activeSection === 'Categories' ? 'page' : undefined}
            onClick={() => setActiveSection('Categories')}
          >
            <svg className="workspace-nav-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M4 6.5 10 3l6 3.5v7L10 17l-6-3.5v-7Z" strokeLinejoin="round" />
              <path d="M10 10v7M10 10l6-3.5M10 10 4 6.5" strokeLinejoin="round" />
            </svg>
            <span className="workspace-nav-label">Categories</span>
          </button>

          {!demoEnabled && (
            <>
              <button
                type="button"
                className={`workspace-nav-item ${activeSection === 'Compliance' ? 'active' : ''}`}
                onClick={() => setActiveSection('Compliance')}
              >
                <span className="workspace-nav-label">Compliance reviews</span>
              </button>
              <button
                type="button"
                className={`workspace-nav-item ${activeSection === 'Users' ? 'active' : ''}`}
                onClick={() => setActiveSection('Users')}
              >
                <span className="workspace-nav-label">User accounts</span>
              </button>
              <button
                type="button"
                className={`workspace-nav-item ${activeSection === 'Complaints' ? 'active' : ''}`}
                onClick={() => setActiveSection('Complaints')}
              >
                <span className="workspace-nav-label">Complaints</span>
              </button>
              <button
                type="button"
                className={`workspace-nav-item ${activeSection === 'Notifications' ? 'active' : ''}`}
                onClick={() => setActiveSection('Notifications')}
              >
                <span className="workspace-nav-label">Notifications</span>
                {(unreadQuery.data?.unreadCount ?? 0) > 0 && (
                  <span className="admin-nav-count tabular-nums">{unreadQuery.data?.unreadCount}</span>
                )}
              </button>
            </>
          )}
        </nav>

        <div className="workspace-user">
          <div className="workspace-user-head">
            <strong>{session.user.fullName}</strong>
            <span className="workspace-role-chip">Admin</span>
          </div>
          <span>{session.user.email}</span>
          <button type="button" className="text-button" onClick={handleSignOut} disabled={isSigningOut}>
            {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <p className="eyebrow">Platform administration</p>
            <h1>
              {activeSection === 'Overview'
                ? 'Administration overview'
                : activeSection === 'Business reviews'
                  ? 'Business verification'
                  : 'Dairy categories'}
            </h1>
            <p>Review marketplace registrations and maintain dairy catalogue configuration.</p>
          </div>

          <div className="workspace-topbar-meta">
            <span className="dl-badge dl-badge-approved">Platform Admin</span>
            {activeSection === 'Business reviews' && (
              <label className="admin-filter">
                <span>Status</span>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">All businesses</option>
                  <option value="pending_review">Pending review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
            )}
          </div>
        </header>

        {demoEnabled && (
          <div className="demo-mode-banner">
            <strong>Development demo mode</strong>
            <span>Persistent fictional data in this browser. No real payments or logistics services.</span>
          </div>
        )}

        <div className="workspace-content">
          {feedback && (
            <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
              {feedback.message}
            </p>
          )}

          {activeSection === 'Overview' && (
            <>
              <div className="workspace-summary-grid">
                <article className="workspace-summary-card mfg-kpi-card">
                  <div className="mfg-kpi-head">
                    <p>Registered businesses</p>
                    <span className="mfg-kpi-icon" aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                  <strong>{businessesQuery.isLoading ? '…' : allBusinesses.length}</strong>
                  <span>
                    {allBusinesses.filter((b) => b.type === 'manufacturer').length} manufacturers ·{' '}
                    {allBusinesses.filter((b) => b.type === 'retailer').length} retailers
                  </span>
                </article>

                <article className="workspace-summary-card mfg-kpi-card">
                  <div className="mfg-kpi-head">
                    <p>Pending verification</p>
                    <span className={`mfg-kpi-icon ${pendingCount > 0 ? 'mfg-kpi-icon-warn' : ''}`} aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <circle cx="10" cy="10" r="7" />
                        <path d="M10 6.5v4l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                  <strong>{businessesQuery.isLoading ? '…' : pendingCount}</strong>
                  <span>{pendingCount > 0 ? 'Awaiting administrator review' : 'Verification queue is clear'}</span>
                </article>

                <article className="workspace-summary-card mfg-kpi-card">
                  <div className="mfg-kpi-head">
                    <p>Approved organizations</p>
                    <span className="mfg-kpi-icon" aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <path d="m4.5 10.5 3.5 3.5 7.5-7.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                  <strong>{businessesQuery.isLoading ? '…' : approvedCount}</strong>
                  <span>{suspendedOrRejectedCount} rejected or suspended</span>
                </article>

                <article className="workspace-summary-card mfg-kpi-card">
                  <div className="mfg-kpi-head">
                    <p>Dairy categories</p>
                    <span className="mfg-kpi-icon" aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <path d="M4 6.5 10 3l6 3.5v7L10 17l-6-3.5v-7Z" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                  <strong>{categoriesQuery.isLoading ? '…' : categories.length}</strong>
                  <span>{categories.filter((c) => c.tracksExpiry).length} with expiry tracking</span>
                </article>
              </div>

              <div className="mfg-overview-grid">
                <section className="workspace-card">
                  <div className="workspace-card-heading">
                    <div>
                      <p className="eyebrow eyebrow-dark">Verification queue</p>
                      <h2>Pending business requests</h2>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      onClick={() => {
                        setStatusFilter('pending_review');
                        setActiveSection('Business reviews');
                      }}
                    >
                      Open queue
                    </button>
                  </div>

                  {businessesQuery.isLoading && <AdminLoadingState label="Loading verification requests…" />}
                  {businessesQuery.isError && (
                    <AdminErrorState
                      message={formatError(businessesQuery.error)}
                      onRetry={() => void businessesQuery.refetch()}
                    />
                  )}
                  {!businessesQuery.isLoading && !businessesQuery.isError && pendingCount === 0 && (
                    <p className="empty-state">No pending verification requests right now.</p>
                  )}
                  {!businessesQuery.isLoading && !businessesQuery.isError && pendingCount > 0 && (
                    <div className="ret-recent-orders">
                      {allBusinesses
                        .filter((b) => b.status === 'pending_review')
                        .slice(0, 5)
                        .map((business) => (
                          <div className="ret-recent-order-row" key={business.id}>
                            <div>
                              <strong>{business.displayName}</strong>
                              <span>
                                {business.type} · {business.registeredAddress.city}, {business.registeredAddress.state}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="button button-secondary button-sm"
                              onClick={() => {
                                setSelectedBusiness(business);
                                setActiveSection('Business reviews');
                              }}
                            >
                              Review
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </section>

                <section className="workspace-card">
                  <div className="workspace-card-heading">
                    <div>
                      <p className="eyebrow eyebrow-dark">Catalogue governance</p>
                      <h2>Configured categories</h2>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      onClick={() => setActiveSection('Categories')}
                    >
                      Manage categories
                    </button>
                  </div>

                  {categoriesQuery.isLoading && <AdminLoadingState label="Loading dairy categories…" />}
                  {categoriesQuery.isError && (
                    <AdminErrorState
                      message={formatError(categoriesQuery.error)}
                      onRetry={() => void categoriesQuery.refetch()}
                    />
                  )}
                  {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length === 0 && (
                    <p className="empty-state">No dairy categories configured yet.</p>
                  )}
                  {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length > 0 && (
                    <div className="ret-recent-orders">
                      {categories.map((category) => (
                        <div className="ret-recent-order-row" key={category.id}>
                          <div>
                            <strong>{category.name}</strong>
                            <span>
                              {category.tracksBatches ? 'Batches tracked' : 'No batch tracking'} ·{' '}
                              {category.tracksExpiry ? 'Expiry tracked' : 'No expiry tracking'}
                            </span>
                          </div>
                          <span className="dl-badge dl-badge-neutral">{category.slug}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {!demoEnabled && activityQuery.data?.recentAuditLogs && activityQuery.data.recentAuditLogs.length > 0 && (
                  <section className="workspace-card mfg-overview-wide">
                    <div className="workspace-card-heading">
                      <div>
                        <p className="eyebrow eyebrow-dark">Audit trail</p>
                        <h2>Recent platform activity</h2>
                      </div>
                      <span className="record-count">{activityQuery.data.recentAuditLogs.length}</span>
                    </div>
                    <ol className="mfg-activity-feed">
                      {activityQuery.data.recentAuditLogs.slice(0, 8).map((log) => (
                        <li className="mfg-activity-item" key={log.id}>
                          <span className="mfg-activity-dot" aria-hidden="true" />
                          <div className="mfg-activity-body">
                            <div className="mfg-activity-title">
                              <strong>{formatStatusLabel(log.action)}</strong>
                              {log.business?.displayName && <span>{log.business.displayName}</span>}
                            </div>
                            <p>
                              {log.actor?.fullName ?? 'Administrator'} · {log.entityType}
                            </p>
                          </div>
                          <time className="mfg-activity-time" dateTime={log.createdAt}>
                            {new Date(log.createdAt).toLocaleString()}
                          </time>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </div>
            </>
          )}

          {activeSection === 'Business reviews' && (
            <>
              <section className="workspace-card">
                <div className="workspace-card-heading mfg-toolbar-wrap">
                  <div>
                    <p className="eyebrow eyebrow-dark">Business queue</p>
                    <h2>Registered organizations</h2>
                  </div>
                  <span className="record-count">{filteredBusinesses.length}</span>
                </div>

                <div className="mfg-filter-bar">
                  <input
                    type="search"
                    className="mfg-search-input"
                    placeholder="Search by business name, legal name, city, or state…"
                    aria-label="Search registered businesses"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                  <div className="mfg-chip-group" role="group" aria-label="Filter by business type">
                    {(['all', 'manufacturer', 'retailer'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`mfg-filter-chip ${typeFilter === t ? 'active' : ''}`}
                        onClick={() => setTypeFilter(t)}
                      >
                        {t === 'all' ? 'All types' : t === 'manufacturer' ? 'Manufacturers' : 'Retailers'}
                      </button>
                    ))}
                  </div>
                </div>

                {businessesQuery.isLoading && <AdminLoadingState label="Loading registered businesses…" />}
                {businessesQuery.isError && (
                  <AdminErrorState
                    message={formatError(businessesQuery.error)}
                    onRetry={() => void businessesQuery.refetch()}
                  />
                )}
                {!businessesQuery.isLoading && !businessesQuery.isError && filteredBusinesses.length === 0 && (
                  <p className="empty-state">No businesses match this filter.</p>
                )}

                {!businessesQuery.isLoading && !businessesQuery.isError && filteredBusinesses.length > 0 && (
                  <div className="admin-queue-stack">
                    {filteredBusinesses.map((business) => (
                      <article
                        className={`admin-queue-card ${selectedBusiness?.id === business.id ? 'selected' : ''}`}
                        key={business.id}
                      >
                        <div className="admin-queue-main">
                          <div className="admin-queue-title-row">
                            <strong>{business.displayName}</strong>
                            <span className="dl-badge dl-badge-neutral">{business.type}</span>
                            <span className={`business-status status-${business.status}`}>
                              {formatStatusLabel(business.status)}
                            </span>
                          </div>
                          <p className="admin-queue-meta">
                            {business.legalName} · {business.registeredAddress.city}, {business.registeredAddress.state}
                          </p>
                          {business.submittedDetails && (
                            <p className="admin-queue-summary">{business.submittedDetails}</p>
                          )}
                        </div>

                        <div className="admin-actions">
                          <button
                            type="button"
                            className="button button-ghost"
                            onClick={() =>
                              setSelectedBusiness((current) => (current?.id === business.id ? null : business))
                            }
                          >
                            {selectedBusiness?.id === business.id ? 'Hide details' : 'View details'}
                          </button>

                          {(business.status === 'pending_review' || business.status === 'rejected') && (
                            <button
                              type="button"
                              className="button button-primary"
                              disabled={isMutatingBusiness}
                              onClick={() => requestBusinessAction(business, 'approve')}
                            >
                              Approve
                            </button>
                          )}
                          {business.status === 'pending_review' && (
                            <button
                              type="button"
                              className="button button-secondary"
                              disabled={isMutatingBusiness}
                              onClick={() => requestBusinessAction(business, 'reject')}
                            >
                              Reject
                            </button>
                          )}
                          {business.status === 'approved' && (
                            <button
                              type="button"
                              className="button button-secondary"
                              disabled={isMutatingBusiness}
                              onClick={() => requestBusinessAction(business, 'suspend')}
                            >
                              Suspend
                            </button>
                          )}
                          {business.status === 'suspended' && (
                            <button
                              type="button"
                              className="button button-primary"
                              disabled={isMutatingBusiness}
                              onClick={() => requestBusinessAction(business, 'reactivate')}
                            >
                              Reactivate
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {detailBusiness && (
                <section className="workspace-card admin-detail-panel" aria-label="Selected business details">
                  <div className="workspace-card-heading mfg-toolbar-wrap">
                    <div>
                      <p className="eyebrow eyebrow-dark">Business verification record</p>
                      <h2>{detailBusiness.displayName}</h2>
                    </div>
                    <div className="mfg-profile-badges">
                      <span className={`business-status status-${detailBusiness.status}`}>
                        {formatStatusLabel(detailBusiness.status)}
                      </span>
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        onClick={() => setSelectedBusiness(null)}
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {businessDetailQuery.isLoading && <AdminLoadingState label="Loading full verification record…" />}

                  <div className="readonly-section-grid">
                    <div className="readonly-card">
                      <h3>Organization &amp; contact</h3>
                      <dl className="readonly-dl">
                        <div>
                          <dt>Legal name</dt>
                          <dd>{detailBusiness.legalName}</dd>
                        </div>
                        <div>
                          <dt>Business type</dt>
                          <dd style={{ textTransform: 'capitalize' }}>{detailBusiness.type}</dd>
                        </div>
                        <div>
                          <dt>Business email</dt>
                          <dd>{detailBusiness.email}</dd>
                        </div>
                        <div>
                          <dt>Business phone</dt>
                          <dd>{detailBusiness.phone}</dd>
                        </div>
                        {detailBusiness.createdBy && (
                          <div>
                            <dt>Submitted by</dt>
                            <dd>{detailBusiness.createdBy.fullName}</dd>
                          </div>
                        )}
                      </dl>
                    </div>

                    <div className="readonly-card">
                      <h3>Compliance &amp; address</h3>
                      <dl className="readonly-dl">
                        <div>
                          <dt>GSTIN</dt>
                          <dd className="tabular-nums">{maskIdentifier(detailBusiness.gstin)}</dd>
                        </div>
                        <div>
                          <dt>FSSAI number</dt>
                          <dd className="tabular-nums">{maskIdentifier(detailBusiness.fssaiNumber)}</dd>
                        </div>
                        <div>
                          <dt>Registered address</dt>
                          <dd>
                            {[
                              detailBusiness.registeredAddress.line1,
                              detailBusiness.registeredAddress.line2,
                              `${detailBusiness.registeredAddress.city}, ${detailBusiness.registeredAddress.state} ${detailBusiness.registeredAddress.postalCode}`,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </dd>
                        </div>
                        <div>
                          <dt>Submitted details</dt>
                          <dd>{detailBusiness.submittedDetails || 'Not provided'}</dd>
                        </div>
                        {detailBusiness.reviewNote && (
                          <div>
                            <dt>Latest review note</dt>
                            <dd>{detailBusiness.reviewNote}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {activeSection === 'Compliance' && !demoEnabled && (
            <section className="workspace-card">
              <div className="workspace-card-heading mfg-toolbar-wrap">
                <div>
                  <p className="eyebrow eyebrow-dark">FSSAI &amp; regulatory verification</p>
                  <h2>Compliance records</h2>
                </div>
                <label className="admin-filter">
                  <span>Status</span>
                  <select value={complianceFilter} onChange={(e) => setComplianceFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="rejected">Rejected</option>
                    <option value="expired">Expired</option>
                  </select>
                </label>
              </div>
              {adminComplianceQuery.isLoading && <AdminLoadingState label="Loading compliance records…" />}
              {adminComplianceQuery.isError && (
                <AdminErrorState
                  message={formatError(adminComplianceQuery.error)}
                  onRetry={() => void adminComplianceQuery.refetch()}
                />
              )}
              {!adminComplianceQuery.isLoading && !adminComplianceQuery.isError && (adminComplianceQuery.data?.length ?? 0) === 0 && (
                <p className="empty-state">No compliance submissions match this filter.</p>
              )}
              <div className="mfg-order-stack">
                {(adminComplianceQuery.data ?? []).map((rec) => (
                  <article className="mfg-order-card" key={rec.id}>
                    <div className="mfg-order-header">
                      <div>
                        <div className="mfg-order-title-row">
                          <strong>{rec.business?.displayName ?? rec.businessId}</strong>
                          <span className={`business-status ${badgeClassForStatus(rec.status)}`}>
                            {formatEnumLabel(rec.status)}
                          </span>
                        </div>
                        <p className="mfg-order-customer">
                          FSSAI {rec.fssaiNumber} ({formatEnumLabel(rec.licenceType)}) · Valid {rec.validFrom} to {rec.expiryDate}
                        </p>
                        {rec.reviewNotes && <p className="workspace-muted">Note: {rec.reviewNotes}</p>}
                      </div>
                      <div className="admin-actions">
                        {rec.documentFileName && (
                          <button
                            type="button"
                            className="button button-ghost button-sm"
                            onClick={() =>
                              void liveApi
                                .downloadComplianceDocument(session.accessToken, rec.id, rec.documentFileName!)
                                .catch((e) => setFeedback({ type: 'error', message: formatError(e) }))
                            }
                          >
                            View document
                          </button>
                        )}
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          onClick={() =>
                            setReviewingCompliance({
                              record: rec,
                              status: rec.status === 'pending' ? 'verified' : 'rejected',
                              notes: rec.reviewNotes ?? '',
                            })
                          }
                        >
                          Review
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {activeSection === 'Users' && !demoEnabled && (
            <section className="workspace-card">
              <div className="workspace-card-heading">
                <div>
                  <p className="eyebrow eyebrow-dark">Account governance</p>
                  <h2>Platform users ({adminUsersQuery.data?.length ?? 0})</h2>
                </div>
              </div>
              {adminUsersQuery.isLoading && <AdminLoadingState label="Loading user accounts…" />}
              {adminUsersQuery.isError && (
                <AdminErrorState
                  message={formatError(adminUsersQuery.error)}
                  onRetry={() => void adminUsersQuery.refetch()}
                />
              )}
              {!adminUsersQuery.isLoading && !adminUsersQuery.isError && (
                <div className="dl-table-wrap">
                  <table className="dl-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Role</th>
                        <th>Business</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(adminUsersQuery.data ?? []).map((u) => (
                        <tr key={u.id}>
                          <td>
                            <strong>{u.fullName}</strong>
                            <div className="workspace-muted">{u.email}</div>
                          </td>
                          <td>{formatEnumLabel(u.role)}</td>
                          <td>{u.business?.displayName ?? '—'}</td>
                          <td>
                            <span className={`business-status ${badgeClassForStatus(u.status)}`}>{u.status}</span>
                          </td>
                          <td>
                            {u.role !== 'platform_admin' && (
                              <button
                                type="button"
                                className="button button-secondary button-sm"
                                disabled={togglingUserId === u.id}
                                onClick={async () => {
                                  setTogglingUserId(u.id);
                                  setFeedback(null);
                                  try {
                                    await liveApi.adminSetUserStatus(
                                      session.accessToken,
                                      u.id,
                                      u.status === 'active' ? 'disable' : 'enable',
                                    );
                                    await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                                  } catch (err) {
                                    setFeedback({ type: 'error', message: formatError(err) });
                                  } finally {
                                    setTogglingUserId(null);
                                  }
                                }}
                              >
                                {togglingUserId === u.id ? 'Updating…' : u.status === 'active' ? 'Disable' : 'Enable'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeSection === 'Complaints' && !demoEnabled && (
            <LiveComplaintsPanel session={session} />
          )}

          {activeSection === 'Notifications' && !demoEnabled && (
            <LiveNotificationsPanel session={session} />
          )}

          {activeSection === 'Categories' && (
            <div className="mfg-two-col-layout">
              <section className="workspace-card">
                <p className="eyebrow eyebrow-dark">Catalogue configuration</p>
                <h2>{editingCategory ? `Edit "${editingCategory.name}"` : 'Create dairy category'}</h2>

                {demoEnabled ? (
                  <div className="dl-notice dl-notice-sage mfg-spaced-notice">
                    Category creation and editing are connected to the live NestJS API (`POST /admin/categories` and `PATCH /admin/categories/:id`). Demo mode displays read-only configured categories.
                  </div>
                ) : (
                  <form className="workspace-form" onSubmit={handleSaveCategory}>
                    <label className="form-field">
                      <span>Category name</span>
                      <input
                        value={catName}
                        onChange={(event) => {
                          const nextName = event.target.value;
                          setCatName(nextName);
                          if (!editingCategory) {
                            setCatSlug(
                              nextName
                                .trim()
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-|-$/g, ''),
                            );
                          }
                        }}
                        placeholder="Flavoured Milk"
                        required
                      />
                    </label>

                    <label className="form-field">
                      <span>URL slug</span>
                      <input
                        value={catSlug}
                        onChange={(event) => setCatSlug(event.target.value)}
                        placeholder="flavoured-milk"
                        required
                      />
                    </label>

                    <div className="admin-checkbox-group">
                      <label className="admin-checkbox-row">
                        <input
                          type="checkbox"
                          checked={catBatches}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setCatBatches(checked);
                            if (!checked) setCatExpiry(false);
                          }}
                        />
                        <span>Track inventory batches / lots</span>
                      </label>

                      <label className="admin-checkbox-row">
                        <input
                          type="checkbox"
                          checked={catExpiry}
                          disabled={!catBatches}
                          onChange={(event) => setCatExpiry(event.target.checked)}
                        />
                        <span>Track batch expiry dates (requires batch tracking)</span>
                      </label>
                    </div>

                    <div className="admin-actions">
                      {editingCategory && (
                        <button type="button" className="button button-ghost" onClick={startCreateCategory}>
                          Cancel edit
                        </button>
                      )}
                      <button type="submit" className="button button-primary" disabled={isSavingCategory}>
                        {isSavingCategory
                          ? 'Saving…'
                          : editingCategory
                            ? 'Save category'
                            : 'Create category'}
                      </button>
                    </div>
                  </form>
                )}
              </section>

              <section className="workspace-card" id="admin-categories">
                <div className="workspace-card-heading">
                  <div>
                    <p className="eyebrow eyebrow-dark">Catalogue configuration</p>
                    <h2>Dairy categories</h2>
                  </div>
                  <span className="record-count">{categories.length}</span>
                </div>

                {categoriesQuery.isLoading && <AdminLoadingState label="Loading dairy categories…" />}
                {categoriesQuery.isError && (
                  <AdminErrorState
                    message={formatError(categoriesQuery.error)}
                    onRetry={() => void categoriesQuery.refetch()}
                  />
                )}
                {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length === 0 && (
                  <p className="empty-state">No dairy categories have been configured yet.</p>
                )}

                {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length > 0 && (
                  <div className="dl-table-wrap mfg-spaced-notice">
                    <table className="dl-table">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th>Slug</th>
                          <th>Batch tracking</th>
                          <th>Expiry tracking</th>
                          {!demoEnabled && <th>Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {categories.map((category) => (
                          <tr key={category.id}>
                            <td>
                              <strong>{category.name}</strong>
                              {category._count && (
                                <div className="admin-cat-count">{category._count.products} products</div>
                              )}
                            </td>
                            <td>
                              <span className="mfg-sku-tag">{category.slug}</span>
                            </td>
                            <td>
                              <span className={`business-status ${category.tracksBatches ? 'status-approved' : 'status-draft'}`}>
                                {category.tracksBatches ? 'Tracked' : 'Off'}
                              </span>
                            </td>
                            <td>
                              <span className={`business-status ${category.tracksExpiry ? 'status-approved' : 'status-draft'}`}>
                                {category.tracksExpiry ? 'Tracked' : 'Off'}
                              </span>
                            </td>
                            {!demoEnabled && (
                              <td>
                                <button
                                  type="button"
                                  className="button button-secondary button-sm"
                                  onClick={() => startEditCategory(category)}
                                >
                                  Edit
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {reviewingCompliance && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="cmp-rev-title">
            <p className="eyebrow eyebrow-dark">Compliance review</p>
            <h2 id="cmp-rev-title">FSSAI {reviewingCompliance.record.fssaiNumber}</h2>
            <form
              className="workspace-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setIsReviewingCompliance(true);
                setFeedback(null);
                try {
                  await liveApi.adminReviewCompliance(session.accessToken, reviewingCompliance.record.id, {
                    status: reviewingCompliance.status,
                    reviewNotes: reviewingCompliance.notes.trim(),
                  });
                  setReviewingCompliance(null);
                  setFeedback({ type: 'success', message: 'Compliance record updated.' });
                  await queryClient.invalidateQueries({ queryKey: ['admin-compliance'] });
                } catch (err) {
                  setFeedback({ type: 'error', message: formatError(err) });
                } finally {
                  setIsReviewingCompliance(false);
                }
              }}
            >
              <label className="form-field">
                <span>Decision</span>
                <select
                  value={reviewingCompliance.status}
                  onChange={(e) =>
                    setReviewingCompliance((c) =>
                      c ? { ...c, status: e.target.value as 'verified' | 'rejected' | 'expired' } : null,
                    )
                  }
                >
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                  <option value="expired">Expired</option>
                </select>
              </label>
              <label className="form-field">
                <span>Review notes (min 3 characters)</span>
                <textarea
                  rows={3}
                  minLength={3}
                  required
                  value={reviewingCompliance.notes}
                  onChange={(e) => setReviewingCompliance((c) => (c ? { ...c, notes: e.target.value } : null))}
                />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" onClick={() => setReviewingCompliance(null)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={isReviewingCompliance}>
                  {isReviewingCompliance ? 'Saving…' : 'Save review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingAction && (
        <div className="admin-modal-backdrop" role="presentation">
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-confirm-title"
          >
            <p className="eyebrow eyebrow-dark">Confirm verification action</p>
            <h2 id="admin-confirm-title">
              {pendingAction.action === 'reject' ? 'Reject business' : 'Suspend business'}
            </h2>
            <p className="admin-modal-copy">
              Confirm {pendingAction.action} for <strong>{pendingAction.business.displayName}</strong>. A review note of at least 3 characters is recorded in the audit log.
            </p>
            <label className="form-field">
              <span>Review note</span>
              <textarea
                rows={3}
                value={pendingAction.note}
                minLength={3}
                onChange={(event) =>
                  setPendingAction((current) => (current ? { ...current, note: event.target.value } : null))
                }
              />
            </label>
            <div className="admin-modal-actions">
              <button
                type="button"
                className="button button-ghost"
                disabled={isMutatingBusiness}
                onClick={() => setPendingAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={isMutatingBusiness || pendingAction.note.trim().length < 3}
                onClick={() =>
                  void executeBusinessAction(pendingAction.business, pendingAction.action, pendingAction.note)
                }
              >
                {isMutatingBusiness
                  ? 'Submitting…'
                  : pendingAction.action === 'reject'
                    ? 'Confirm rejection'
                    : 'Confirm suspension'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminLoadingState({ label }: { label: string }) {
  return (
    <div className="admin-state-box" role="status">
      <p>{label}</p>
    </div>
  );
}

function AdminErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="admin-error-box" role="alert">
      <div>
        <strong>Unable to load records</strong>
        <p>{message}</p>
      </div>
      <button type="button" className="button button-secondary button-sm" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
