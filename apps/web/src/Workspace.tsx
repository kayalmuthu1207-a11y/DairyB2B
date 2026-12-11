import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  type AppRole,
  type AuthSession,
  isDemoRepositoryEnabled,
  requestApi,
  restoreSession,
  signIn,
  signOut,
} from './lib/api';

type WorkspaceType = 'manufacturer' | 'retailer';
type WorkspaceSection =
  | 'Overview'
  | 'Products'
  | 'Inventory'
  | 'Orders'
  | 'Dispatch'
  | 'Deliveries'
  | 'Production units'
  | 'Browse Products'
  | 'My Cart'
  | 'My Orders'
  | 'Track Delivery'
  | 'Saved Suppliers'
  | 'Branches'
  | 'Business Profile';

type Address = {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
};

type Business = {
  id: string;
  type: WorkspaceType;
  legalName: string;
  displayName: string;
  email: string;
  phone: string;
  status: string;
  submittedDetails: string;
  gstin: string | null;
  fssaiNumber: string | null;
  expiryAlertLeadDays: number | null;
  registeredAddress: Address;
};

type BusinessLocation = {
  id: string;
  name: string;
  status: string;
  address: Address;
  contactName: string;
  contactPhone: string;
};

type ProductCategory = {
  id: string;
  name: string;
  slug: string;
  tracksBatches: boolean;
  tracksExpiry: boolean;
};

type DemoProduct = {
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

type DemoOrder = {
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

type Feedback = { type: 'error' | 'success'; message: string };

function workspaceForRole(role: AppRole): string | null {
  if (role === 'platform_admin') {
    return '/admin';
  }
  if (role === 'manufacturer_owner' || role === 'manufacturer_staff') {
    return '/manufacturer';
  }
  if (role === 'retailer_owner' || role === 'retailer_staff') {
    return '/retailer';
  }
  return null;
}

function roleBelongsToWorkspace(role: AppRole, type: WorkspaceType): boolean {
  return type === 'manufacturer'
    ? role === 'manufacturer_owner' || role === 'manufacturer_staff'
    : role === 'retailer_owner' || role === 'retailer_staff';
}

export function WorkspaceChoicePage() {
  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main">
        <p className="eyebrow eyebrow-dark">DairyLink workspace</p>
        <h1>Choose your workspace</h1>
        <p className="portal-lead">Sign in with your DairyLink account to open the workspace assigned to your role.</p>
        <div className="workspace-choice-grid">
          <WorkspaceChoice
            title="Manufacturer"
            description="Manage your business profile and production locations. Product, stock, and order tools will appear when their API is available."
            href="/manufacturer"
            action="Manufacturer workspace"
          />
          <WorkspaceChoice
            title="Retailer"
            description="Manage your business profile and branches. Browse, cart, and order tools require the product and order APIs."
            href="/retailer"
            action="Retailer portal"
          />
          <WorkspaceChoice
            title="Delivery partner"
            description="Delivery partner accounts and assigned delivery records are not supported by the current backend."
            href="/delivery"
            action="View delivery availability"
          />
          <WorkspaceChoice
            title="Administrator"
            description="Review business registrations and manage product category configuration."
            href="/admin"
            action="Admin workspace"
          />
        </div>
        <p className="portal-footer">New to DairyLink? <a href="/join">Create an account</a></p>
      </main>
    </div>
  );
}

function WorkspaceChoice({ title, description, href, action }: { title: string; description: string; href: string; action: string }) {
  return (
    <article className="workspace-choice-card">
      <span className="workspace-choice-mark" aria-hidden="true">{title.charAt(0)}</span>
      <h2>{title}</h2>
      <p>{description}</p>
      <a className="button button-secondary" href={href}>{action}</a>
    </article>
  );
}

export function LoginPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const session = await signIn(
        String(formData.get('email') ?? '').trim(),
        String(formData.get('password') ?? ''),
      );
      const destination = workspaceForRole(session.user.role);
      if (!destination) {
        await signOut();
        setFeedback({ type: 'error', message: 'This account role does not have a supported workspace yet.' });
        return;
      }

      window.location.assign(destination);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Sign-in failed. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main login-main">
        <p className="eyebrow eyebrow-dark">Welcome back</p>
        <h1>Sign in to DairyLink</h1>
        <p className="portal-lead">Use your registered business account. Your role determines which workspace opens.</p>
        {isDemoRepositoryEnabled() && (
          <details className="demo-credentials">
            <summary>Development demo accounts</summary>
            <p>Manufacturer owner: <strong>manufacturer.owner@dairylink.demo</strong></p>
            <p>Manufacturer staff: <strong>manufacturer.staff@dairylink.demo</strong></p>
            <p>Retailer owner: <strong>retailer.owner@dairylink.demo</strong></p>
            <p>Retailer staff: <strong>retailer.staff@dairylink.demo</strong></p>
            <p>Administrator: <strong>admin@dairylink.demo</strong></p>
            <p>Password for every account: <strong>DemoPass123!</strong></p>
          </details>
        )}
        <form className="portal-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {feedback && <p className={`form-feedback ${feedback.type}`} role="alert">{feedback.message}</p>}
          <button type="submit" className="button button-primary button-large registration-submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="portal-footer">Need an account? <a href="/join">Join DairyLink</a></p>
      </main>
    </div>
  );
}

export function RoleWorkspacePage({ type }: { type: WorkspaceType }) {
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: restoreSession,
    retry: false,
    staleTime: 0,
  });

  if (sessionQuery.isLoading) {
    return <AccessMessage title="Opening your workspace" message="Checking your DairyLink session…" />;
  }

  if (sessionQuery.isError || !sessionQuery.data) {
    const isUnauthorized = sessionQuery.error instanceof ApiError && sessionQuery.error.status === 401;
    return (
      <AccessMessage
        title="Sign in required"
        message={isUnauthorized ? 'Sign in to access your business workspace.' : `We could not verify your session. ${getErrorText(sessionQuery.error)}`}
        actionHref={`/login?next=/${type}`}
        actionLabel="Sign in"
      />
    );
  }

  const session = sessionQuery.data;
  if (!roleBelongsToWorkspace(session.user.role, type)) {
    const correctWorkspace = workspaceForRole(session.user.role);
    return (
      <AccessMessage
        title="This workspace is for a different role"
        message="Your account can only access the workspace assigned to its role."
        actionHref={correctWorkspace ?? '/workspace'}
        actionLabel={correctWorkspace ? 'Open your workspace' : 'Choose a workspace'}
      />
    );
  }

  return <RoleWorkspace session={session} type={type} />;
}

export function DeliveryPartnerPage() {
  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main">
        <p className="eyebrow eyebrow-dark">Delivery partner</p>
        <h1>Delivery workspace</h1>
        <section className="dependency-panel">
          <span className="dependency-label">Not available yet</span>
          <h2>Delivery operations are not connected</h2>
          <p>
            The current backend has no delivery-partner account role, delivery assignment model, or delivery status API.
            No route, assignment, or live tracking data is being shown or simulated.
          </p>
          <p>Required backend support includes a delivery partner role, assigned delivery records, pickup and delivery transitions, and failed-delivery reasons.</p>
          <a className="button button-secondary" href="/workspace">Back to workspaces</a>
        </section>
      </main>
    </div>
  );
}

type AdminBusiness = Business & {
  createdBy?: { id: string; fullName: string; email: string };
  reviewedBy?: { id: string; fullName: string; email: string } | null;
};

export function AdminWorkspacePage() {
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: restoreSession,
    retry: false,
  });

  if (sessionQuery.isLoading) {
    return <AccessMessage title="Opening admin workspace" message="Checking your DairyLink session…" />;
  }

  if (sessionQuery.isError || !sessionQuery.data) {
    return (
      <AccessMessage
        title="Sign in required"
        message="Use a platform administrator account to access business reviews."
        actionHref="/login?next=/admin"
        actionLabel="Sign in"
      />
    );
  }

  if (sessionQuery.data.user.role !== 'platform_admin') {
    return (
      <AccessMessage
        title="Administrator access required"
        message="This workspace is restricted to platform administrators."
        actionHref="/workspace"
        actionLabel="Choose a workspace"
      />
    );
  }

  return <AdminWorkspace session={sessionQuery.data} />;
}

function AdminWorkspace({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const businessesQuery = useQuery({
    queryKey: ['admin-businesses', statusFilter],
    queryFn: () => requestApi<AdminBusiness[]>(
      `/admin/businesses${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`,
      session.accessToken,
    ),
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => requestApi<ProductCategory[]>('/admin/categories', session.accessToken),
  });

  async function updateBusinessStatus(business: AdminBusiness, action: 'approve' | 'reject' | 'suspend' | 'reactivate') {
    setFeedback(null);
    try {
      await requestApi<AdminBusiness>(`/admin/businesses/${business.id}/${action}`, session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ reviewNote: action === 'approve' || action === 'reactivate' ? 'Reviewed by the platform administrator.' : `Business ${action}d after review.` }),
      });
      setFeedback({ type: 'success', message: `${business.displayName} was ${action === 'reactivate' ? 'reactivated' : `${action}d`}.` });
      await queryClient.invalidateQueries({ queryKey: ['admin-businesses'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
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

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <span className="workspace-brand-copy"><small>Platform administration</small><strong>DairyLink</strong></span>
        </a>
        <nav className="workspace-nav" aria-label="Administrator navigation">
          <button type="button" className="workspace-nav-item active"><span className="workspace-nav-indicator" />Business reviews</button>
          <button type="button" className="workspace-nav-item" onClick={() => document.getElementById('admin-categories')?.scrollIntoView()}><span className="workspace-nav-indicator" />Categories</button>
        </nav>
        <div className="workspace-user">
          <strong>{session.user.fullName}</strong>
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
            <h1>Business verification</h1>
            <p>Review marketplace registrations and maintain dairy categories.</p>
          </div>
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
        </header>

        <div className="workspace-content">
          {feedback && <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
          <section className="workspace-card">
            <div className="workspace-card-heading">
              <div><p className="eyebrow eyebrow-dark">Business queue</p><h2>Registered organizations</h2></div>
              <span className="record-count">{businessesQuery.data?.length ?? 0}</span>
            </div>
            {businessesQuery.isLoading && <LoadingPanel />}
            {businessesQuery.isError && <ErrorPanel message={getErrorText(businessesQuery.error)} />}
            {!businessesQuery.isLoading && !businessesQuery.isError && businessesQuery.data?.length === 0 && <p className="empty-state">No businesses match this filter.</p>}
            {businessesQuery.data?.map((business) => (
              <article className="admin-business-row" key={business.id}>
                <div>
                  <strong>{business.displayName}</strong>
                  <span>{business.legalName} · {business.type} · {business.registeredAddress.city}, {business.registeredAddress.state}</span>
                </div>
                <span className={`business-status status-${business.status}`}>{formatStatus(business.status)}</span>
                <div className="admin-actions">
                  {(business.status === 'pending_review' || business.status === 'rejected') && (
                    <button type="button" className="button button-primary" onClick={() => updateBusinessStatus(business, 'approve')}>Approve</button>
                  )}
                  {business.status === 'pending_review' && (
                    <button type="button" className="button button-secondary" onClick={() => updateBusinessStatus(business, 'reject')}>Reject</button>
                  )}
                  {business.status === 'approved' && (
                    <button type="button" className="button button-secondary" onClick={() => updateBusinessStatus(business, 'suspend')}>Suspend</button>
                  )}
                  {business.status === 'suspended' && (
                    <button type="button" className="button button-primary" onClick={() => updateBusinessStatus(business, 'reactivate')}>Reactivate</button>
                  )}
                </div>
              </article>
            ))}
          </section>

          <section className="workspace-card" id="admin-categories">
            <div className="workspace-card-heading">
              <div><p className="eyebrow eyebrow-dark">Catalogue configuration</p><h2>Dairy categories</h2></div>
              <span className="record-count">{categoriesQuery.data?.length ?? 0}</span>
            </div>
            {categoriesQuery.isLoading && <LoadingPanel />}
            {categoriesQuery.isError && <ErrorPanel message={getErrorText(categoriesQuery.error)} />}
            {categoriesQuery.data?.map((category) => (
              <div className="admin-category-row" key={category.id}>
                <strong>{category.name}</strong>
                <span>{category.tracksBatches ? 'Batches tracked' : 'No batch tracking'} · {category.tracksExpiry ? 'Expiry tracked' : 'No expiry tracking'}</span>
              </div>
            ))}
          </section>
        </div>
      </main>
    </div>
  );
}

function AccessMessage({ title, message, actionHref, actionLabel }: { title: string; message: string; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main">
        <section className="dependency-panel">
          <p className="eyebrow eyebrow-dark">DairyLink workspace</p>
          <h1>{title}</h1>
          <p>{message}</p>
          <div className="workspace-message-actions">
            {actionHref && actionLabel && <a className="button button-primary" href={actionHref}>{actionLabel}</a>}
            <a className="button button-secondary" href="/">Back to home</a>
          </div>
        </section>
      </main>
    </div>
  );
}

function PortalHeader() {
  return (
    <header className="landing-header">
      <div className="container nav-shell">
        <a className="brand-wrap" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <span className="brand-tag">DairyLink</span>
        </a>
        <div className="nav-actions">
          <a className="button button-secondary" href="/">Home</a>
        </div>
      </div>
    </header>
  );
}

function RoleWorkspace({ session, type }: { session: AuthSession; type: WorkspaceType }) {
  const queryClient = useQueryClient();
  const user = session.user;
  const isOwner = user.role === 'manufacturer_owner' || user.role === 'retailer_owner';
  const sections: WorkspaceSection[] = type === 'manufacturer'
    ? ['Overview', 'Products', 'Inventory', 'Orders', 'Dispatch', 'Deliveries', 'Production units', 'Business Profile']
    : ['Overview', 'Browse Products', 'My Cart', 'My Orders', 'Track Delivery', 'Saved Suppliers', 'Branches', 'Business Profile'];
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('Overview');
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  const businessQuery = useQuery({
    queryKey: ['business', user.businessId],
    queryFn: () => requestApi<Business>('/businesses/current', session.accessToken),
    enabled: Boolean(user.businessId),
    retry: false,
  });

  const locationPath = type === 'manufacturer' ? '/production-units' : '/branches';
  const locationsQuery = useQuery({
    queryKey: ['workspace-locations', type, user.businessId],
    queryFn: () => requestApi<BusinessLocation[]>(locationPath, session.accessToken),
    enabled: Boolean(user.businessId),
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ['product-categories'],
    queryFn: () => requestApi<ProductCategory[]>('/categories', session.accessToken),
    enabled: type === 'retailer' && activeSection === 'Browse Products',
    retry: false,
  });

  async function handleSignOut() {
    setIsSigningOut(true);
    setSignOutError('');
    try {
      await signOut();
      queryClient.clear();
      window.location.assign('/');
    } catch (error) {
      setSignOutError(getErrorText(error));
      setIsSigningOut(false);
    }
  }

  if (user.mustChangePassword) {
    return <ChangePasswordForm session={session} />;
  }

  const business = businessQuery.data;
  const locationCount = locationsQuery.data?.length;

  const content = (() => {
    if (activeSection === 'Overview') {
      return (
        <OverviewPanel
          type={type}
          business={business}
          businessLoading={businessQuery.isLoading && Boolean(user.businessId)}
          needsBusinessSetup={!user.businessId}
          businessError={businessQuery.isError ? getErrorText(businessQuery.error) : undefined}
          locationCount={locationCount}
          locationsLoading={locationsQuery.isLoading && Boolean(user.businessId)}
          locationsError={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
          onOpenProfile={() => setActiveSection('Business Profile')}
        />
      );
    }

    if (activeSection === 'Business Profile') {
      if (!user.businessId && isOwner) {
        return (
          <BusinessProfilePanel
            session={session}
            type={type}
            onSaved={() => window.location.reload()}
          />
        );
      }
      if (!user.businessId) {
        return <FeatureMessage title="Business profile is not linked" message="Ask your business owner to finish setup before using this workspace." />;
      }
      if (businessQuery.isLoading) return <LoadingPanel />;
      if (businessQuery.isError || !business) return <ErrorPanel message={getErrorText(businessQuery.error)} />;
      return (
        <BusinessProfilePanel
          session={session}
          type={type}
          business={business}
          onSaved={() => window.location.reload()}
        />
      );
    }

    if (activeSection === 'Production units' || activeSection === 'Branches') {
      if (!user.businessId) return <FeatureMessage title="Complete your business profile first" message="Your locations can be managed after your business profile is created." />;
      return (
        <LocationPanel
          session={session}
          type={type}
          locations={locationsQuery.data}
          isLoading={locationsQuery.isLoading}
          error={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ['workspace-locations', type, user.businessId] })}
        />
      );
    }

    if (type === 'retailer' && activeSection === 'Browse Products') {
      if (isDemoRepositoryEnabled()) {
        return <DemoRetailerCatalogue session={session} />;
      }
      return <RetailerCatalogue categories={categoriesQuery.data} isLoading={categoriesQuery.isLoading} error={categoriesQuery.isError ? getErrorText(categoriesQuery.error) : undefined} />;
    }

    if (isDemoRepositoryEnabled()) {
      if (type === 'manufacturer' && activeSection === 'Products') {
        return <DemoProductPanel session={session} />;
      }
      if (type === 'manufacturer' && activeSection === 'Inventory') {
        return <DemoInventoryPanel session={session} />;
      }
      if (type === 'manufacturer' && ['Orders', 'Dispatch', 'Deliveries'].includes(activeSection)) {
        return <DemoManufacturerOrdersPanel session={session} section={activeSection} />;
      }
      if (type === 'retailer' && activeSection === 'My Cart') {
        return <DemoCartPanel session={session} />;
      }
      if (type === 'retailer' && ['My Orders', 'Track Delivery'].includes(activeSection)) {
        return <DemoRetailerOrdersPanel session={session} />;
      }
    }

    const unavailableMessage = type === 'manufacturer'
      ? 'The current API and database do not provide product, inventory, order, dispatch, or delivery records. These controls are unavailable until those backend modules exist.'
      : 'The current API and database do not provide published products, cart operations, orders, saved suppliers, or delivery tracking. No sample catalogue or orders are shown.';

    return <FeatureMessage title={`${activeSection} is not connected yet`} message={unavailableMessage} />;
  })();

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <span className="workspace-brand-copy"><small>{type === 'manufacturer' ? 'Manufacturer workspace' : 'Retailer portal'}</small><strong>DairyLink</strong></span>
        </a>
        <nav className="workspace-nav" aria-label={`${type} workspace navigation`}>
          {sections.map((section) => (
            <button
              key={section}
              type="button"
              className={`workspace-nav-item ${activeSection === section ? 'active' : ''}`}
              aria-current={activeSection === section ? 'page' : undefined}
              onClick={() => setActiveSection(section)}
            >
              <span className="workspace-nav-indicator" aria-hidden="true" />
              {section}
            </button>
          ))}
        </nav>
        <div className="workspace-user">
          <strong>{user.fullName}</strong>
          <span>{user.email}</span>
          <button type="button" className="text-button" onClick={handleSignOut} disabled={isSigningOut}>
            {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
          {signOutError && <p className="inline-error">{signOutError}</p>}
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <p className="eyebrow">{type === 'manufacturer' ? 'Manufacturer workspace' : 'Retailer workspace'}</p>
            <h1>{activeSection}</h1>
            <p>
              {business?.displayName ??
                (businessQuery.isError
                  ? `Business profile unavailable: ${getErrorText(businessQuery.error)}`
                  : user.businessId
                    ? 'Loading your business profile…'
                    : 'Business setup')}
            </p>
          </div>
          {business && <span className={`business-status status-${business.status}`}>{formatStatus(business.status)}</span>}
        </header>
        {isDemoRepositoryEnabled() && (
          <div className="demo-mode-banner">
            <strong>Development demo mode</strong>
            <span>Persistent fictional data in this browser. No real payments or logistics services.</span>
          </div>
        )}
        {content}
      </main>
    </div>
  );
}

function OverviewPanel({
  type,
  business,
  businessLoading,
  needsBusinessSetup,
  businessError,
  locationCount,
  locationsLoading,
  locationsError,
  onOpenProfile,
}: {
  type: WorkspaceType;
  business?: Business;
  businessLoading: boolean;
  needsBusinessSetup: boolean;
  businessError?: string;
  locationCount?: number;
  locationsLoading: boolean;
  locationsError?: string;
  onOpenProfile: () => void;
}) {
  const manufacturer = type === 'manufacturer';
  return (
    <div className="workspace-content">
      {business?.status === 'pending_review' && (
        <div className="review-notice">
          Your business is awaiting review. Marketplace operations become available when the required services are connected and the business review is complete.
        </div>
      )}
      {needsBusinessSetup && !businessLoading && (
        <div className="review-notice">
          {manufacturer ? 'Create your manufacturer business profile to begin workspace setup.' : 'Create your retailer business profile to begin workspace setup.'}
          {' '}<button type="button" className="inline-link" onClick={onOpenProfile}>Open Business Profile</button>
        </div>
      )}
      <div className="workspace-summary-grid">
        <SummaryCard
          label={manufacturer ? 'Production units' : 'Retail branches'}
          value={businessLoading || locationsLoading ? '…' : locationsError ? 'Unavailable' : needsBusinessSetup ? '—' : locationCount ?? 0}
          detail={locationsError ?? (business ? 'From your business account' : 'Complete business setup to begin')}
        />
        <SummaryCard label={manufacturer ? 'Active products' : 'Product listings'} value="Not available" detail="Product catalogue API is not implemented" />
        <SummaryCard label={manufacturer ? 'Low-stock alerts' : 'Cart'} value="Not available" detail="Inventory and cart APIs are not implemented" />
        <SummaryCard label={manufacturer ? 'Orders awaiting dispatch' : 'My orders'} value="Not available" detail="Order API is not implemented" />
      </div>
      {businessError && <ErrorPanel message={businessError} />}
      {locationsError && <ErrorPanel message={locationsError} />}
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Workspace status</p>
        <h2>                {business?.displayName ?? (needsBusinessSetup ? 'Business setup required' : 'Business profile unavailable')}</h2>
        <p>
          {business
            ? `Business profile status: ${formatStatus(business.status)}. ${manufacturer ? 'Product, inventory and order records are not available in the current backend.' : 'The supplier catalogue, cart and order records are not available in the current backend.'}`
            : needsBusinessSetup
              ? 'Use Business Profile to register your organization with the existing DairyLink business API.'
              : businessError ?? 'Your business profile is being loaded.'}
        </p>
        <button type="button" className="button button-secondary" onClick={onOpenProfile}>
          Business Profile
        </button>
      </section>
    </div>
  );
}

function SummaryCard({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <article className="workspace-summary-card">
      <p>{label}</p>
      <strong>{value}</strong>
      <span>{detail}</span>
    </article>
  );
}

function BusinessProfilePanel({
  session,
  type,
  business,
  onSaved,
}: {
  session: AuthSession;
  type: WorkspaceType;
  business?: Business;
  onSaved: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const editable = session.user.role === 'manufacturer_owner' || session.user.role === 'retailer_owner';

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
      await requestApi<Business>(
        business ? '/businesses/current' : '/businesses',
        session.accessToken,
        { method: business ? 'PATCH' : 'POST', body: JSON.stringify(input) },
      );
      setFeedback({ type: 'success', message: business ? 'Business profile updated.' : 'Business profile submitted for review.' });
      onSaved();
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="workspace-card">
      <div className="workspace-card-heading">
        <div>
          <p className="eyebrow eyebrow-dark">{business ? 'Business details' : 'Business onboarding'}</p>
          <h2>{business ? 'Business Profile' : 'Set up your business'}</h2>
        </div>
        {business && <span className={`business-status status-${business.status}`}>{formatStatus(business.status)}</span>}
      </div>
      {business?.status === 'pending_review' && <p className="review-note">Your submitted details are awaiting platform review.</p>}
      {!business && <p className="workspace-muted">This creates a real business profile and submits it for review.</p>}
      <form className="workspace-form" onSubmit={handleSubmit}>
        <fieldset disabled={!editable}>
          <div className="workspace-form-grid">
            <label className="form-field"><span>Legal business name</span><input name="legalName" defaultValue={business?.legalName} required maxLength={200} /></label>
            <label className="form-field"><span>Display name</span><input name="displayName" defaultValue={business?.displayName} required maxLength={200} /></label>
            <label className="form-field"><span>Business email</span><input name="email" type="email" defaultValue={business?.email ?? session.user.email} required maxLength={254} /></label>
            <label className="form-field"><span>Business phone</span><input name="phone" type="tel" defaultValue={business?.phone ?? session.user.phone ?? ''} required maxLength={32} /></label>
            <label className="form-field"><span>GSTIN <small>(optional)</small></span><input name="gstin" defaultValue={business?.gstin ?? ''} maxLength={32} /></label>
            <label className="form-field"><span>FSSAI number <small>(optional)</small></span><input name="fssaiNumber" defaultValue={business?.fssaiNumber ?? ''} maxLength={64} /></label>
            <label className="form-field form-field-wide"><span>Registered address</span><input name="line1" defaultValue={business?.registeredAddress.line1} required maxLength={200} /></label>
            <label className="form-field"><span>Address line 2 <small>(optional)</small></span><input name="line2" defaultValue={business?.registeredAddress.line2 ?? ''} maxLength={200} /></label>
            <label className="form-field"><span>City</span><input name="city" defaultValue={business?.registeredAddress.city} required maxLength={100} /></label>
            <label className="form-field"><span>State</span><input name="state" defaultValue={business?.registeredAddress.state} required maxLength={100} /></label>
            <label className="form-field"><span>Postal code</span><input name="postalCode" defaultValue={business?.registeredAddress.postalCode} required maxLength={16} /></label>
            <label className="form-field form-field-wide"><span>Business details</span><textarea name="submittedDetails" defaultValue={business?.submittedDetails} required maxLength={2000} rows={3} /></label>
          </div>
        </fieldset>
        {feedback && <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
        {editable && <button className="button button-primary" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : business ? 'Save business profile' : 'Submit business profile'}</button>}
        {!editable && <p className="workspace-muted">Only a business owner can change these details.</p>}
        {!editable && business && <p className="workspace-muted">Business type: {type}</p>}
      </form>
    </section>
  );
}

function LocationPanel({
  session,
  type,
  locations,
  isLoading,
  error,
  onCreated,
}: {
  session: AuthSession;
  type: WorkspaceType;
  locations?: BusinessLocation[];
  isLoading: boolean;
  error?: string;
  onCreated: () => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const isOwner = session.user.role === 'manufacturer_owner' || session.user.role === 'retailer_owner';
  const locationName = type === 'manufacturer' ? 'production unit' : 'retail branch';
  const title = type === 'manufacturer' ? 'Production units' : 'Retail branches';
  const endpoint = type === 'manufacturer' ? '/production-units' : '/branches';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setIsSaving(true);
    setFeedback(null);
    try {
      await requestApi<BusinessLocation>(endpoint, session.accessToken, {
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
      setFeedback({ type: 'success', message: `The ${locationName} was added.` });
      onCreated();
    } catch (requestError) {
      setFeedback({ type: 'error', message: getErrorText(requestError) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="workspace-content">
      {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div><p className="eyebrow eyebrow-dark">Business locations</p><h2>{title}</h2></div>
          <span className="record-count">{locations?.length ?? 0}</span>
        </div>
        {isLoading && <LoadingPanel />}
        {error && <ErrorPanel message={error} />}
        {!isLoading && !error && locations?.length === 0 && <p className="empty-state">No {locationName}s have been added to this business yet.</p>}
        {locations && locations.length > 0 && (
          <div className="location-list">
            {locations.map((location) => (
              <article className="location-row" key={location.id}>
                <div><strong>{location.name}</strong><span>{location.address.line1}, {location.address.city}, {location.address.state} {location.address.postalCode}</span></div>
                <span className={`business-status status-${location.status}`}>{formatStatus(location.status)}</span>
              </article>
            ))}
          </div>
        )}
      </section>

      {isOwner && (
        <section className="workspace-card">
          <p className="eyebrow eyebrow-dark">Add location</p>
          <h2>New {locationName}</h2>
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
            {feedback && <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
            <button className="button button-primary" type="submit" disabled={isSaving}>{isSaving ? 'Adding…' : `Add ${locationName}`}</button>
          </form>
        </section>
      )}
      {!isOwner && <p className="workspace-muted">Only a business owner can add locations.</p>}
    </div>
  );
}

function DemoProductPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const productsQuery = useQuery({
    queryKey: ['demo-products'],
    queryFn: () => requestApi<DemoProduct[]>('/products', session.accessToken),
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
          tiers: [{ minimumQuantity: Number(data.get('tierQuantity')), unitPricePaise: Math.round(Number(data.get('tierPrice')) * 100) }],
        }),
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Product created as a draft.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-products'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    } finally {
      setIsSaving(false);
    }
  }

  async function publish(product: DemoProduct) {
    setFeedback(null);
    try {
      await requestApi(`/products/${product.id}/publish`, session.accessToken, { method: 'POST' });
      setFeedback({ type: 'success', message: `${product.name} is now published.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-products'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  return (
    <div className="workspace-content">
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Product catalogue</p>
        <h2>Create a dairy product</h2>
        <form className="workspace-form" onSubmit={handleCreate}>
          <div className="workspace-form-grid">
            <label className="form-field"><span>Product name</span><input name="name" required /></label>
            <label className="form-field"><span>Category</span><input name="category" defaultValue="Milk" required /></label>
            <label className="form-field"><span>SKU</span><input name="sku" required /></label>
            <label className="form-field"><span>Sale unit</span><input name="unit" placeholder="1 litre pouch" required /></label>
            <label className="form-field"><span>Minimum order quantity</span><input name="moq" type="number" min="1" defaultValue="20" required /></label>
            <label className="form-field"><span>Tier minimum quantity</span><input name="tierQuantity" type="number" min="1" defaultValue="20" required /></label>
            <label className="form-field"><span>Tier price (₹)</span><input name="tierPrice" type="number" min="1" step="0.01" defaultValue="52" required /></label>
            <label className="form-field form-field-wide"><span>Description</span><textarea name="description" rows={2} /></label>
          </div>
          {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
          <button className="button button-primary" type="submit" disabled={isSaving}>{isSaving ? 'Creating…' : 'Create draft product'}</button>
        </form>
      </section>
      <section className="workspace-card">
        <div className="workspace-card-heading"><div><p className="eyebrow eyebrow-dark">Products</p><h2>Your catalogue</h2></div><span className="record-count">{productsQuery.data?.length ?? 0}</span></div>
        {productsQuery.isLoading && <LoadingPanel />}
        {productsQuery.data?.map((product) => (
          <article className="location-row" key={product.id}>
            <div><strong>{product.name}</strong><span>{product.sku} · {product.unit} · MOQ {product.moq}</span></div>
            <div className="admin-actions">
              <span className={`business-status status-${product.status === 'published' ? 'approved' : 'pending_review'}`}>{product.status}</span>
              {product.status === 'draft' && <button type="button" className="button button-secondary" onClick={() => publish(product)}>Publish</button>}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
function RetailerCatalogue({ categories, isLoading, error }: { categories?: ProductCategory[]; isLoading: boolean; error?: string }) {
  return (
    <div className="workspace-content">
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Wholesale catalogue</p>
        <h2>Browse dairy products</h2>
        {isLoading && <LoadingPanel />}
        {error && <ErrorPanel message={error} />}
        {categories?.map((category) => <span className="category-chip" key={category.id}>{category.name}</span>)}
      </section>
      <FeatureMessage title="Catalogue not connected" message="Published product, cart, and order APIs are not available in the PostgreSQL-backed application yet." />
    </div>
  );
}

function DemoInventoryPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const productsQuery = useQuery({
    queryKey: ['demo-inventory'],
    queryFn: () => requestApi<DemoProduct[]>('/inventory', session.accessToken),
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
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  return (
    <div className="workspace-content">
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Production-unit inventory</p>
        <h2>Receive stock</h2>
        <form className="workspace-form" onSubmit={receiveStock}>
          <div className="workspace-form-grid">
            <label className="form-field"><span>Product</span><select name="productId" required>{productsQuery.data?.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
            <label className="form-field"><span>Quantity</span><input name="quantity" type="number" min="1" required /></label>
            <label className="form-field"><span>Lot / batch reference</span><input name="lot" required /></label>
            <label className="form-field"><span>Expiry date</span><input name="expiryDate" type="date" required /></label>
          </div>
          {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
          <button className="button button-primary" type="submit">Record stock receipt</button>
        </form>
      </section>
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Available batches</p>
        <h2>Stock ledger</h2>
        {productsQuery.data?.map((product) => (
          <div key={product.id} className="location-list">
            <div className="location-row"><div><strong>{product.name}</strong><span>{product.sku}</span></div></div>
            {product.batches.map((batch) => (
              <div className="location-row" key={batch.id}>
                <div><strong>{batch.lot}</strong><span>Expiry {batch.expiryDate}</span></div>
                <span className="business-status status-approved">{batch.onHand - batch.reserved} available / {batch.reserved} reserved</span>
              </div>
            ))}
            {!product.batches.length && <p className="empty-state">No stock batches recorded.</p>}
          </div>
        ))}
      </section>
    </div>
  );
}

function DemoManufacturerOrdersPanel({ session, section }: { session: AuthSession; section: string }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [deliveryCharge, setDeliveryCharge] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<DemoOrder[]>('/orders', session.accessToken),
  });
  const settingsQuery = useQuery({
    queryKey: ['demo-delivery-settings'],
    queryFn: () => requestApi<{ chargePaise: number; conditionsNote: string }>('/delivery-settings', session.accessToken),
  });

  async function action(order: DemoOrder, actionName: 'accept' | 'reject' | 'reserve' | 'process' | 'dispatch', extra: Record<string, unknown> = {}) {
    setFeedback(null);
    try {
      await requestApi(`/orders/${order.id}/${actionName}`, session.accessToken, { method: 'POST', body: JSON.stringify(extra) });
      setFeedback({ type: 'success', message: `${order.orderNumber}: ${actionName} completed.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['demo-inventory'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  async function saveDeliverySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    try {
      await requestApi('/delivery-settings', session.accessToken, {
        method: 'PUT',
        body: JSON.stringify({ chargePaise: Math.round(Number(deliveryCharge) * 100), minimumOrderPaise: null, conditionsNote: deliveryNote }),
      });
      await queryClient.invalidateQueries({ queryKey: ['demo-delivery-settings'] });
      setFeedback({ type: 'success', message: 'Delivery charge settings saved.' });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  async function updateDeliveryStatus(order: DemoOrder, status: 'in_transit' | 'delivered' | 'failed', trackingReference: string) {
    try {
      await requestApi(`/orders/${order.id}/delivery`, session.accessToken, { method: 'POST', body: JSON.stringify({ status, trackingReference }) });
      setFeedback({ type: 'success', message: `Delivery marked ${status}.` });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  const incoming = ordersQuery.data?.filter((order) => order.status !== 'completed' && order.status !== 'rejected') ?? [];
  return (
    <div className="workspace-content">
      {section === 'Deliveries' && (
        <section className="workspace-card">
          <p className="eyebrow eyebrow-dark">Delivery configuration</p>
          <h2>Manual delivery settings</h2>
          <form className="workspace-form" onSubmit={saveDeliverySettings}>
            <div className="workspace-form-grid">
              <label className="form-field"><span>Delivery charge (₹)</span><input type="number" min="0" step="0.01" value={deliveryCharge || (settingsQuery.data ? (settingsQuery.data.chargePaise / 100).toString() : '50')} onChange={(event) => setDeliveryCharge(event.target.value)} /></label>
              <label className="form-field"><span>Conditions</span><input value={deliveryNote || settingsQuery.data?.conditionsNote || ''} onChange={(event) => setDeliveryNote(event.target.value)} /></label>
            </div>
            <button className="button button-primary" type="submit">Save delivery settings</button>
          </form>
        </section>
      )}
      {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
      <section className="workspace-card">
        <div className="workspace-card-heading"><div><p className="eyebrow eyebrow-dark">{section}</p><h2>Manufacturer orders</h2></div><span className="record-count">{incoming.length}</span></div>
        {incoming.map((order) => (
          <article className="admin-business-row" key={order.id}>
            <div><strong>{order.orderNumber}</strong><span>{order.retailerName} · {order.branchName} · ₹{(order.totalPaise / 100).toFixed(2)}</span></div>
            <span className={`business-status status-${order.status === 'rejected' ? 'rejected' : 'pending_review'}`}>{order.status}</span>
            <div className="admin-actions">
              {order.status === 'submitted' && <>
                <button type="button" className="button button-primary" onClick={() => action(order, 'accept')}>Accept</button>
                <button type="button" className="button button-secondary" onClick={() => action(order, 'reject')}>Reject</button>
              </>}
              {order.status === 'accepted' && <button type="button" className="button button-primary" onClick={() => action(order, 'reserve', { productionUnitId: 'unit-a' })}>Reserve FEFO</button>}
              {order.status === 'reserved' && <button type="button" className="button button-primary" onClick={() => action(order, 'process')}>Process</button>}
              {order.status === 'processing' && <button type="button" className="button button-primary" onClick={() => action(order, 'dispatch', { deliveryMode: 'manufacturer_managed', trackingReference: `MAN-${order.orderNumber}` })}>Dispatch</button>}
              {order.status === 'dispatched' && <>
                <button type="button" className="button button-secondary" onClick={() => updateDeliveryStatus(order, 'in_transit', `MAN-${order.orderNumber}`)}>In transit</button>
                <button type="button" className="button button-primary" onClick={() => updateDeliveryStatus(order, 'delivered', `MAN-${order.orderNumber}`)}>Delivered</button>
                <button type="button" className="button button-secondary" onClick={() => updateDeliveryStatus(order, 'failed', `MAN-${order.orderNumber}`)}>Failed</button>
              </>}
            </div>
          </article>
        ))}
        {!incoming.length && <p className="empty-state">No active manufacturer orders.</p>}
      </section>
    </div>
  );
}

function DemoRetailerCatalogue({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const productsQuery = useQuery({
    queryKey: ['demo-discovery'],
    queryFn: () => requestApi<DemoProduct[]>('/products/discover', session.accessToken),
  });
  const cartQuery = useQuery({
    queryKey: ['demo-cart'],
    queryFn: () => requestApi<Array<{ productId: string; quantity: number }>>('/cart', session.accessToken),
  });

  async function addToCart(product: DemoProduct) {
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
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  return (
    <div className="workspace-content">
      {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Manufacturer discovery</p>
        <h2>Nandini Valley Dairy</h2>
        <p className="workspace-muted">Coimbatore, Tamil Nadu · Fictional approved manufacturer</p>
        {productsQuery.data?.map((product) => (
          <article className="location-row" key={product.id}>
            <div><strong>{product.name}</strong><span>{product.sku} · {product.unit} · MOQ {product.moq}</span></div>
            <button type="button" className="button button-primary" onClick={() => addToCart(product)}>Add to cart</button>
          </article>
        ))}
      </section>
    </div>
  );
}

function DemoCartPanel({ session }: { session: AuthSession }) {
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
    queryFn: () => requestApi<DemoProduct[]>('/products/discover', session.accessToken),
  });
  const branchesQuery = useQuery({
    queryKey: ['demo-branches'],
    queryFn: () => requestApi<Array<{ id: string; name: string }>>('/branches', session.accessToken),
  });
  const deliveryQuery = useQuery({
    queryKey: ['demo-delivery-settings'],
    queryFn: () => requestApi<{ chargePaise: number }>('/delivery-settings', session.accessToken),
  });

  const items = (cartQuery.data ?? []).map((cartItem) => {
    const product = productsQuery.data?.find((item) => item.id === cartItem.productId);
    const tier = product ? [...product.tiers].reverse().find((candidate) => cartItem.quantity >= candidate.minimumQuantity) : undefined;
    return { cartItem, product, unitPricePaise: tier?.unitPricePaise ?? 0 };
  });
  const subtotal = items.reduce((sum, item) => sum + item.cartItem.quantity * item.unitPricePaise, 0);
  const deliveryCharge = deliveryQuery.data?.chargePaise ?? 0;

  async function updateQuantity(productId: string, quantity: number) {
    const itemsToSave = (cartQuery.data ?? []).map((item) => item.productId === productId ? { ...item, quantity } : item).filter((item) => item.quantity > 0);
    await requestApi('/cart', session.accessToken, { method: 'PUT', body: JSON.stringify({ items: itemsToSave }) });
    await queryClient.invalidateQueries({ queryKey: ['demo-cart'] });
  }

  async function checkout() {
    setFeedback(null);
    try {
      await requestApi('/orders/checkout', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ branchId, paymentMethod }),
      });
      setFeedback({ type: 'success', message: 'Order created and submitted to the manufacturer.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-cart'] });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  return (
    <div className="workspace-content">
      {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Shopping cart</p>
        <h2>Review and checkout</h2>
        {!items.length && <p className="empty-state">Your cart is empty. Add a published product first.</p>}
        {items.map(({ cartItem, product, unitPricePaise }) => (
          <div className="location-row" key={cartItem.productId}>
            <div><strong>{product?.name ?? cartItem.productId}</strong><span>{cartItem.quantity} × ₹{(unitPricePaise / 100).toFixed(2)}</span></div>
            <input
              aria-label={`Quantity for ${product?.name ?? 'product'}`}
              className="cart-quantity"
              type="number"
              min={product?.moq ?? 1}
              value={cartItem.quantity}
              onChange={(event) => updateQuantity(cartItem.productId, Number(event.target.value))}
            />
          </div>
        ))}
      </section>
      {items.length > 0 && (
        <section className="workspace-card">
          <div className="workspace-form-grid">
            <label className="form-field"><span>Receiving branch</span><select value={branchId} onChange={(event) => setBranchId(event.target.value)}>{branchesQuery.data?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
            <label className="form-field"><span>Payment method</span><select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as 'prepaid' | 'pay_on_delivery')}><option value="pay_on_delivery">Pay on delivery (simulated)</option><option value="prepaid">Prepaid (simulated)</option></select></label>
          </div>
          <div className="order-total">
            <span>Products <strong>₹{(subtotal / 100).toFixed(2)}</strong></span>
            <span>Delivery <strong>₹{(deliveryCharge / 100).toFixed(2)}</strong></span>
            <span className="order-total-final">Total <strong>₹{((subtotal + deliveryCharge) / 100).toFixed(2)}</strong></span>
          </div>
          <button type="button" className="button button-primary" onClick={checkout}>Place demo order</button>
        </section>
      )}
    </div>
  );
}

function DemoRetailerOrdersPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const ordersQuery = useQuery({
    queryKey: ['demo-orders'],
    queryFn: () => requestApi<DemoOrder[]>('/orders', session.accessToken),
  });
  const myOrders = ordersQuery.data?.filter((order) => order.retailerName === 'Fresh Cart Retail') ?? [];

  async function recordPayment(order: DemoOrder) {
    setFeedback(null);
    try {
      await requestApi(`/payments/${order.id}/simulate`, session.accessToken, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Simulated prepaid payment recorded.' });
      await queryClient.invalidateQueries({ queryKey: ['demo-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    }
  }

  return (
    <div className="workspace-content">
      {feedback && <p className={`form-feedback ${feedback.type}`}>{feedback.message}</p>}
      <section className="workspace-card">
        <p className="eyebrow eyebrow-dark">Order history</p>
        <h2>Retailer orders</h2>
        {myOrders.map((order) => (
          <article className="order-history-card" key={order.id}>
            <div className="location-row">
              <div><strong>{order.orderNumber}</strong><span>{order.branchName} · ₹{(order.totalPaise / 100).toFixed(2)}</span></div>
              <span className="business-status status-pending_review">{order.status}</span>
            </div>
            <div className="payment-delivery-row">
              <span><small>Payment</small>{order.paymentStatus.replace(/_/g, ' ')}</span>
              <span><small>Delivery</small>{order.deliveryStatus.replace(/_/g, ' ')}</span>
              {order.trackingReference && <span><small>Tracking</small>{order.trackingReference}</span>}
            </div>
            {order.paymentMethod === 'prepaid' && order.paymentStatus === 'awaiting_payment' && <button type="button" className="button button-secondary" onClick={() => recordPayment(order)}>Record simulated payment</button>}
            <ol className="order-history">
              {order.history.map((event, index) => <li key={`${event.at}-${index}`}><strong>{event.label}</strong><span>{new Date(event.at).toLocaleString()}</span></li>)}
            </ol>
          </article>
        ))}
        {!myOrders.length && <p className="empty-state">No retailer orders yet.</p>}
      </section>
    </div>
  );
}

function FeatureMessage({ title, message }: { title: string; message: string }) {
  return (
    <section className="dependency-panel">
      <span className="dependency-label">Backend dependency</span>
      <h2>{title}</h2>
      <p>{message}</p>
    </section>
  );
}

function ErrorPanel({ message }: { message: string }) {
  return <p className="form-feedback error" role="alert">{message}</p>;
}

function LoadingPanel() {
  return <p className="workspace-muted" role="status">Loading your business data…</p>;
}

function ChangePasswordForm({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const currentPassword = String(formData.get('currentPassword') ?? '');
    const newPassword = String(formData.get('newPassword') ?? '');
    if (newPassword !== String(formData.get('confirmPassword') ?? '')) {
      setFeedback({ type: 'error', message: 'The new passwords do not match.' });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      await requestApi('/auth/change-password', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      queryClient.setQueryData(['auth', 'session'], {
        ...session,
        user: { ...session.user, mustChangePassword: false },
      });
      setFeedback({ type: 'success', message: 'Password updated. Your workspace is ready.' });
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main login-main">
        <p className="eyebrow eyebrow-dark">Account security</p>
        <h1>Change your temporary password</h1>
        <p className="portal-lead">Your business administrator requires a password change before you continue.</p>
        <form className="portal-form" onSubmit={handleSubmit}>
          <label className="form-field"><span>Current password</span><input name="currentPassword" type="password" autoComplete="current-password" required /></label>
          <label className="form-field"><span>New password</span><input name="newPassword" type="password" minLength={12} maxLength={72} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,72}" required /><small>12–72 characters, with at least one letter and one number.</small></label>
          <label className="form-field"><span>Confirm new password</span><input name="confirmPassword" type="password" minLength={12} maxLength={72} required /></label>
          {feedback && <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
          <button className="button button-primary button-large registration-submit" type="submit" disabled={isSaving}>{isSaving ? 'Updating…' : 'Update password'}</button>
        </form>
      </main>
    </div>
  );
}

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatStatus(status: string): string {
  return status.replace(/_/g, ' ');
}
