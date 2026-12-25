import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminWorkspacePanel } from './components/AdminPanels';
import { EmailVerificationBanner, SessionLogoutActions } from './components/AuthRecoveryPages';
import { AuthSplitShell, PasswordVisibilityToggle } from './components/AuthShell';
import {
  LiveManufacturerCreditPanel,
  LiveManufacturerInventoryPanel,
  LiveManufacturerOrdersPanel,
  LiveManufacturerOverviewPanel,
  LiveManufacturerProductsPanel,
} from './components/LiveManufacturerPanels';
import {
  LiveRetailerBrowsePanel,
  LiveRetailerCartPanel,
  LiveRetailerCreditPanel,
  LiveRetailerOrdersPanel,
  LiveRetailerOverviewPanel,
  LiveRetailerSuppliersPanel,
} from './components/LiveRetailerPanels';
import {
  ManufacturerInventoryPanel,
  ManufacturerLocationsPanel,
  ManufacturerOrdersPanel,
  ManufacturerOverviewPanel,
  ManufacturerProductsPanel,
  ManufacturerProfilePanel,
} from './components/ManufacturerPanels';
import {
  RetailerBranchesPanel,
  RetailerBrowsePanel,
  RetailerCartPanel,
  RetailerOrdersPanel,
  RetailerOverviewPanel,
  RetailerProfilePanel,
  RetailerSavedSuppliersPanel,
} from './components/RetailerPanels';
import {
  LiveComplaintsPanel,
  LiveCompliancePanel,
  LiveNotificationsPanel,
  LiveTeamStaffPanel,
} from './components/SharedWorkspacePanels';
import { StaffPermissionNotice } from './components/StaffAccessUI';
import { liveApi } from './lib/marketplace-api';
import {
  ApiError,
  type AppRole,
  type AuthSession,
  fetchDemoStatus,
  isDemoRepositoryEnabled,
  requestApi,
  restoreSession,
  signIn,
  signInAsDemo,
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
  | 'Credit'
  | 'Complaints'
  | 'Compliance'
  | 'Team & Staff'
  | 'Notifications'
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

const ALLOWED_INTERNAL_REDIRECT_PATHS = new Set([
  '/',
  '/workspace',
  '/dashboard',
  '/delivery',
  '/manufacturer',
  '/retailer',
  '/admin',
]);

function resolveSafePostLoginPath(nextParam: string | null | undefined, role: AppRole): string | null {
  const defaultWorkspace = workspaceForRole(role);
  if (!defaultWorkspace) {
    return null;
  }
  const raw = typeof nextParam === 'string' ? nextParam.trim() : '';
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return defaultWorkspace;
  }
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return defaultWorkspace;
    }
  }
  let parsed: URL;
  try {
    parsed = new URL(raw, 'https://dairylink.invalid');
  } catch {
    return defaultWorkspace;
  }
  if (parsed.origin !== 'https://dairylink.invalid') {
    return defaultWorkspace;
  }
  const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
  if (!ALLOWED_INTERNAL_REDIRECT_PATHS.has(normalizedPath)) {
    return defaultWorkspace;
  }
  if (normalizedPath === '/admin' && role !== 'platform_admin') {
    return defaultWorkspace;
  }
  if (normalizedPath === '/manufacturer' && !roleBelongsToWorkspace(role, 'manufacturer')) {
    return defaultWorkspace;
  }
  if (normalizedPath === '/retailer' && !roleBelongsToWorkspace(role, 'retailer')) {
    return defaultWorkspace;
  }
  return `${normalizedPath}${parsed.search}${parsed.hash}`;
}

export function WorkspaceChoicePage() {
  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main">
        <div className="portal-hero-banner">
          <div>
            <p className="eyebrow eyebrow-dark">DairyLink workspace</p>
            <h1>Choose your workspace</h1>
            <p className="portal-lead">Sign in with your DairyLink account to open the workspace assigned to your role.</p>
          </div>
          <div className="portal-hero-actions">
            <a className="button button-primary" href="/login">Sign in</a>
            <a className="button button-secondary" href="/join">Create account</a>
          </div>
        </div>

        <div className="workspace-choice-grid">
          <WorkspaceChoice
            title="Manufacturer"
            description="Manage production units, dairy product catalogues, FEFO batch inventory, wholesale orders, dispatch, credit lines, and compliance."
            href="/manufacturer"
            action="Manufacturer workspace"
            badge="Active workspace"
            icon={
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
                <path d="M14.5 8h.01M14.5 11h.01" strokeLinecap="round" />
              </svg>
            }
          />
          <WorkspaceChoice
            title="Retailer"
            description="Discover verified dairy suppliers, compare wholesale tiers, manage branch carts and checkout, track deliveries, and file complaints."
            href="/retailer"
            action="Retailer portal"
            badge="Active workspace"
            icon={
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M3 8.5h14l-1.2-4.5H4.2L3 8.5Z" strokeLinejoin="round" />
                <path d="M4.5 8.5V16h11V8.5M8.5 16v-4h3v4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
          />
          <WorkspaceChoice
            title="Delivery partner"
            description="Delivery partner accounts and assigned delivery records are not supported by the current backend."
            href="/delivery"
            action="View delivery availability"
            badge="Planned module"
            muted
            icon={
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M2.5 5.5h9v8h-9v-8Zm9 3h3.2l2.3 2.5v2.5h-5.5v-5Z" strokeLinejoin="round" />
                <circle cx="6" cy="14.5" r="1.5" />
                <circle cx="14.5" cy="14.5" r="1.5" />
              </svg>
            }
          />
          <WorkspaceChoice
            title="Administrator"
            description="Review business registrations and manage product category configuration."
            href="/admin"
            action="Admin workspace"
            badge="Platform governance"
            icon={
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M10 2.5 16 5v4.5c0 4-2.5 6.8-6 8-3.5-1.2-6-4-6-8V5l6-2.5Z" strokeLinejoin="round" />
                <path d="m7.5 10 1.8 1.8 3.4-3.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
          />
        </div>
        <p className="portal-footer">New to DairyLink? <a href="/join">Create an account</a></p>
      </main>
    </div>
  );
}

function WorkspaceChoice({
  title,
  description,
  href,
  action,
  badge,
  icon,
  muted = false,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
  badge: string;
  icon: ReactNode;
  muted?: boolean;
}) {
  return (
    <article className={`workspace-choice-card ${muted ? 'workspace-choice-card-muted' : ''}`}>
      <div className="workspace-choice-top">
        <span className="workspace-choice-mark" aria-hidden="true">{icon}</span>
        <span className={`dl-badge ${muted ? 'dl-badge-neutral' : 'dl-badge-approved'}`}>{badge}</span>
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      <a className="button button-secondary" href={href}>
        {action} <span aria-hidden="true">→</span>
      </a>
    </article>
  );
}

export function LoginPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [demoSubmittingRole, setDemoSubmittingRole] = useState<'manufacturer' | 'retailer' | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const nextParam = searchParams.get('next');
  const passwordChanged = searchParams.get('passwordChanged') === '1';
  const sessionExpired = searchParams.get('sessionExpired') === '1';
  const [feedback, setFeedback] = useState<Feedback | null>(
    passwordChanged
      ? { type: 'success', message: 'Password updated. Please sign in with your new password.' }
      : sessionExpired
        ? { type: 'error', message: 'Your session expired. Sign in again to continue.' }
        : null,
  );

  const demoStatusQuery = useQuery({
    queryKey: ['auth', 'demo-status'],
    queryFn: fetchDemoStatus,
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  async function completeLogin(session: AuthSession) {
    const destination = resolveSafePostLoginPath(nextParam, session.user.role);
    if (!destination) {
      await signOut();
      setFeedback({ type: 'error', message: 'This account role does not have a supported workspace yet.' });
      return;
    }

    window.location.assign(destination);
  }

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
      await completeLogin(session);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Sign-in failed. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDemoLogin(role: 'manufacturer' | 'retailer') {
    setFeedback(null);
    setDemoSubmittingRole(role);
    try {
      const session = await signInAsDemo(role);
      await completeLogin(session);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Demo login is currently unavailable.',
      });
    } finally {
      setDemoSubmittingRole(null);
    }
  }

  const demoRoles = demoStatusQuery.data?.enabled ? demoStatusQuery.data.roles : [];

  return (
    <AuthSplitShell
      eyebrow="Welcome back"
      title="Sign in to DairyLink"
      subtitle="Use your registered business account. Your role determines which workspace opens."
      asideEyebrow="Enterprise Access"
      asideTitle="Your dairy supply workspace, ready when you are."
      asideDescription="Sign in once and DairyLink routes your session directly to your Manufacturer, Retailer, or Platform Admin workspace."
      headerAction={{ href: '/join', label: 'Create account' }}
      footer={
        <p className="portal-footer">
          Need an account? <a href="/join">Join DairyLink</a> ·{' '}
          <a href="/verify-email">Verify email</a> · <a href="/workspace">Browse workspaces</a>
        </p>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="form-field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="username" placeholder="name@company.com" required />
        </label>
        <label className="form-field">
          <span>Password</span>
          <div className="password-input-wrap">
            <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required />
            <PasswordVisibilityToggle
              visible={showPassword}
              onToggle={() => setShowPassword((prev) => !prev)}
              label="password"
            />
          </div>
        </label>
        <div className="auth-inline-links">
          <a href="/forgot-password">Forgot password?</a>
        </div>
        {feedback && <p className={`form-feedback ${feedback.type}`} role="alert">{feedback.message}</p>}
        <button type="submit" className="button button-primary button-large registration-submit" disabled={isSubmitting || demoSubmittingRole !== null}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      {demoRoles.length > 0 && (
        <section className="sample-login-panel" aria-label="Sample workspace login">
          <div className="sample-login-head">
            <div>
              <strong>Sample Login</strong>
              <span>Explore DairyLink with restricted fictional preview accounts.</span>
            </div>
            <span className="dl-badge dl-badge-neutral">Read-only</span>
          </div>
          <div className="sample-login-buttons">
            {demoRoles.map((option) => (
              <button
                key={option.role}
                type="button"
                className="button button-secondary sample-login-btn"
                onClick={() => handleDemoLogin(option.role)}
                disabled={isSubmitting || demoSubmittingRole !== null}
                title={option.description}
              >
                {demoSubmittingRole === option.role ? `Opening ${option.label}…` : option.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {isDemoRepositoryEnabled() && (
        <details className="demo-credentials">
          <summary>Development demo accounts</summary>
          <div className="demo-credentials-grid">
            <p><span>Manufacturer owner</span><strong>manufacturer.owner@dairylink.demo</strong></p>
            <p><span>Manufacturer staff</span><strong>manufacturer.staff@dairylink.demo</strong></p>
            <p><span>Retailer owner</span><strong>retailer.owner@dairylink.demo</strong></p>
            <p><span>Retailer staff</span><strong>retailer.staff@dairylink.demo</strong></p>
            <p><span>Administrator</span><strong>admin@dairylink.demo</strong></p>
            <p className="demo-password-note">Password for every account: <strong>DemoPass123!</strong></p>
          </div>
        </details>
      )}
    </AuthSplitShell>
  );
}

export function RoleWorkspacePage({ type }: { type: WorkspaceType }) {
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: restoreSession,
    retry: false,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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
        <div className="portal-hero-banner">
          <div>
            <p className="eyebrow eyebrow-dark">Delivery partner</p>
            <h1>Delivery workspace</h1>
            <p className="portal-lead">
              Dedicated delivery-partner accounts and dispatch assignment workflows are planned for a future backend phase.
            </p>
          </div>
          <div className="portal-hero-actions">
            <a className="button button-primary" href="/workspace">Back to workspaces</a>
            <a className="button button-secondary" href="/login">Sign in</a>
          </div>
        </div>

        <section className="dependency-panel delivery-status-panel">
          <div className="delivery-status-head">
            <span className="dependency-label">Not available yet</span>
            <span className="dl-badge dl-badge-pending">Backend dependency</span>
          </div>
          <h2>Delivery operations are not connected</h2>
          <p>
            The current backend has no delivery-partner account role, delivery assignment model, or delivery status API.
            No route, assignment, or live tracking data is being shown or simulated.
          </p>
          <p>
            Today, manufacturer-managed delivery charges and tracking references are recorded directly on manufacturer and retailer orders.
          </p>
        </section>

        <section className="delivery-scope-section" aria-labelledby="delivery-scope-heading">
          <div className="delivery-scope-header">
            <p className="eyebrow eyebrow-dark">Required backend scope</p>
            <h2 id="delivery-scope-heading">How delivery partner operations will connect</h2>
          </div>

          <div className="delivery-scope-grid">
            <article className="delivery-scope-card">
              <span className="step-number">01</span>
              <h3>Partner role &amp; onboarding</h3>
              <p>Support for a dedicated delivery-partner account role alongside manufacturer and retailer workspaces.</p>
            </article>
            <article className="delivery-scope-card">
              <span className="step-number">02</span>
              <h3>Assigned delivery records</h3>
              <p>Structured assignment records linking dispatched wholesale orders to verified delivery partners.</p>
            </article>
            <article className="delivery-scope-card">
              <span className="step-number">03</span>
              <h3>Pickup &amp; status transitions</h3>
              <p>Audited pickup, in-transit, delivered, and failed-delivery reason transitions visible to buyers and suppliers.</p>
            </article>
          </div>
        </section>

        <div className="delivery-cta-bar">
          <div>
            <strong>Operating as a manufacturer or retailer?</strong>
            <span>Use your assigned business workspace or create an organization account.</span>
          </div>
          <div className="mfg-quick-actions">
            <a className="button button-primary" href="/join">Create an account</a>
            <a className="button button-secondary" href="/">Back to home</a>
          </div>
        </div>
      </main>
    </div>
  );
}

export function AdminWorkspacePage() {
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: restoreSession,
    retry: false,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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

  if (sessionQuery.data.user.mustChangePassword) {
    return <ChangePasswordForm session={sessionQuery.data} />;
  }

  return <AdminWorkspacePanel session={sessionQuery.data} />;
}

function AccessMessage({ title, message, actionHref, actionLabel }: { title: string; message: string; actionHref?: string; actionLabel?: string }) {
  const isChecking = !actionHref;
  const isRestricted = Boolean(actionHref && !actionHref.startsWith('/login'));
  return (
    <div className="portal-page">
      <PortalHeader />
      <main className="portal-main access-main">
        <section className="access-card" role={isChecking ? 'status' : 'region'} aria-live="polite">
          <div className="access-card-top">
            <div className={`access-icon ${isChecking ? 'access-icon-loading' : 'access-icon-alert'}`} aria-hidden="true">
              {isChecking ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="12" r="8.5" strokeOpacity="0.25" />
                  <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" strokeLinecap="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="5" y="11" width="14" height="9" rx="2.5" />
                  <path d="M8 11V7.5a4 4 0 1 1 8 0V11" strokeLinecap="round" />
                </svg>
              )}
            </div>
            <span className={`dl-badge ${isChecking ? 'dl-badge-neutral' : isRestricted ? 'dl-badge-rejected' : 'dl-badge-pending'}`}>
              {isChecking ? 'Verifying session' : isRestricted ? 'Access restricted' : 'Sign in required'}
            </span>
          </div>
          <p className="eyebrow eyebrow-dark">DairyLink workspace</p>
          <h1>{title}</h1>
          <p className="access-message-copy">{message}</p>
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
          <a className="button button-ghost button-sm" href="/workspace">Workspaces</a>
          <a className="button button-secondary button-sm" href="/">Home</a>
        </div>
      </div>
    </header>
  );
}

function RoleWorkspace({ session, type }: { session: AuthSession; type: WorkspaceType }) {
  const queryClient = useQueryClient();
  const user = session.user;
  const isOwner = user.role === 'manufacturer_owner' || user.role === 'retailer_owner';
  const isDemoUser = Boolean(user.isDemo);
  const demoMode = isDemoRepositoryEnabled();
  const sections: WorkspaceSection[] = demoMode
    ? type === 'manufacturer'
      ? ['Overview', 'Products', 'Inventory', 'Orders', 'Dispatch', 'Deliveries', 'Production units', 'Business Profile']
      : ['Overview', 'Browse Products', 'My Cart', 'My Orders', 'Track Delivery', 'Saved Suppliers', 'Branches', 'Business Profile']
    : type === 'manufacturer'
      ? [
          'Overview',
          'Products',
          'Inventory',
          'Orders',
          'Dispatch',
          'Deliveries',
          'Production units',
          ...(isOwner ? (['Credit', 'Team & Staff'] as WorkspaceSection[]) : []),
          'Complaints',
          'Compliance',
          'Notifications',
          'Business Profile',
        ]
      : [
          'Overview',
          'Browse Products',
          'Saved Suppliers',
          'My Cart',
          'My Orders',
          'Track Delivery',
          'Branches',
          ...(isOwner ? (['Credit', 'Team & Staff'] as WorkspaceSection[]) : []),
          'Complaints',
          'Compliance',
          'Notifications',
          'Business Profile',
        ];
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('Overview');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [recentOrderNotice, setRecentOrderNotice] = useState<string | null>(null);

  function navigateSection(nextSection: WorkspaceSection) {
    if (nextSection !== 'My Orders') {
      setRecentOrderNotice(null);
    }
    setActiveSection(nextSection);
  }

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

  const unreadNotificationsQuery = useQuery({
    queryKey: ['live-notifications-unread'],
    queryFn: () => liveApi.getUnreadNotificationCount(session.accessToken),
    enabled: !demoMode,
    retry: false,
  });

  if (user.mustChangePassword) {
    return <ChangePasswordForm session={session} />;
  }

  const business = businessQuery.data;
  const locationCount = locationsQuery.data?.length;
  const locations = locationsQuery.data ?? [];

  const content = (() => {
    if (activeSection === 'Overview') {
      if (!demoMode) {
        return type === 'manufacturer' ? (
          <LiveManufacturerOverviewPanel
            session={session}
            business={business}
            businessLoading={businessQuery.isLoading && Boolean(user.businessId)}
            needsBusinessSetup={!user.businessId}
            businessError={businessQuery.isError ? getErrorText(businessQuery.error) : undefined}
            locationCount={locationCount}
            locationsLoading={locationsQuery.isLoading && Boolean(user.businessId)}
            locationsError={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
            onOpenProfile={() => setActiveSection('Business Profile')}
            onNavigate={(section) => setActiveSection(section as WorkspaceSection)}
          />
        ) : (
          <LiveRetailerOverviewPanel
            session={session}
            business={business}
            businessLoading={businessQuery.isLoading && Boolean(user.businessId)}
            needsBusinessSetup={!user.businessId}
            businessError={businessQuery.isError ? getErrorText(businessQuery.error) : undefined}
            locationCount={locationCount}
            locationsLoading={locationsQuery.isLoading && Boolean(user.businessId)}
            locationsError={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
            branches={locations}
            onOpenProfile={() => navigateSection('Business Profile')}
            onNavigate={(section) => navigateSection(section as WorkspaceSection)}
          />
        );
      }
      if (type === 'manufacturer') {
        return (
          <ManufacturerOverviewPanel
            session={session}
            business={business}
            businessLoading={businessQuery.isLoading && Boolean(user.businessId)}
            needsBusinessSetup={!user.businessId}
            businessError={businessQuery.isError ? getErrorText(businessQuery.error) : undefined}
            locationCount={locationCount}
            locationsLoading={locationsQuery.isLoading && Boolean(user.businessId)}
            locationsError={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
            onOpenProfile={() => setActiveSection('Business Profile')}
            onNavigateSection={(section) => setActiveSection(section)}
          />
        );
      }
      return (
        <RetailerOverviewPanel
          session={session}
          business={business}
          businessLoading={businessQuery.isLoading && Boolean(user.businessId)}
          needsBusinessSetup={!user.businessId}
          businessError={businessQuery.isError ? getErrorText(businessQuery.error) : undefined}
          locationCount={locationCount}
          locationsLoading={locationsQuery.isLoading && Boolean(user.businessId)}
          locationsError={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
          onOpenProfile={() => setActiveSection('Business Profile')}
          onNavigateSection={(section) => setActiveSection(section)}
        />
      );
    }

    if (activeSection === 'Business Profile') {
      if (!user.businessId && isOwner && !isDemoUser) {
        return type === 'manufacturer' ? (
          <ManufacturerProfilePanel session={session} onSaved={() => window.location.reload()} />
        ) : (
          <RetailerProfilePanel session={session} onSaved={() => window.location.reload()} />
        );
      }
      if (!user.businessId) {
        return (
          <div className="workspace-content">
            <StaffPermissionNotice
              title="Business profile is not linked"
              message={
                isDemoUser
                  ? 'This demo account does not have a linked business profile yet.'
                  : 'Ask your business owner to finish setup before using this workspace.'
              }
              actionLabel="Back to Overview"
              onAction={() => setActiveSection('Overview')}
            />
          </div>
        );
      }
      if (businessQuery.isLoading) return <LoadingPanel />;
      if (businessQuery.isError || !business) return <ErrorPanel message={getErrorText(businessQuery.error)} />;
      return type === 'manufacturer' ? (
        <ManufacturerProfilePanel session={session} business={business} onSaved={() => window.location.reload()} />
      ) : (
        <RetailerProfilePanel session={session} business={business} onSaved={() => window.location.reload()} />
      );
    }

    if (activeSection === 'Production units' || activeSection === 'Branches') {
      if (!user.businessId) {
        return (
          <div className="workspace-content">
            <StaffPermissionNotice
              title="Complete your business profile first"
              message={
                isOwner
                  ? 'Your locations can be managed after your business profile is created.'
                  : 'Ask your business owner to complete organization setup before viewing locations.'
              }
              actionLabel={isOwner ? 'Open Business Profile' : 'Back to Overview'}
              onAction={() => setActiveSection(isOwner ? 'Business Profile' : 'Overview')}
            />
          </div>
        );
      }
      if (type === 'manufacturer') {
        return (
          <ManufacturerLocationsPanel
            session={session}
            locations={locationsQuery.data}
            isLoading={locationsQuery.isLoading}
            error={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
            onCreated={() => queryClient.invalidateQueries({ queryKey: ['workspace-locations', type, user.businessId] })}
          />
        );
      }
      return (
        <RetailerBranchesPanel
          session={session}
          locations={locationsQuery.data}
          isLoading={locationsQuery.isLoading}
          error={locationsQuery.isError ? getErrorText(locationsQuery.error) : undefined}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ['workspace-locations', type, user.businessId] })}
        />
      );
    }

    if (!demoMode) {
      if (activeSection === 'Compliance') return <LiveCompliancePanel session={session} />;
      if (activeSection === 'Team & Staff') {
        return <LiveTeamStaffPanel session={session} workspaceType={type} locations={locations} />;
      }
      if (activeSection === 'Complaints') return <LiveComplaintsPanel session={session} />;
      if (activeSection === 'Notifications') return <LiveNotificationsPanel session={session} />;

      if (type === 'manufacturer') {
        if (!user.businessId) {
          return (
            <StaffPermissionNotice
              title="Complete your business profile first"
              message={
                isOwner
                  ? 'Create your business profile to unlock products, inventory, and orders.'
                  : 'Ask your business owner to complete organization setup.'
              }
              actionLabel={isOwner ? 'Open Business Profile' : 'Back to Overview'}
              onAction={() => setActiveSection(isOwner ? 'Business Profile' : 'Overview')}
            />
          );
        }
        if (activeSection === 'Products') return <LiveManufacturerProductsPanel session={session} units={locations} />;
        if (activeSection === 'Inventory') return <LiveManufacturerInventoryPanel session={session} units={locations} />;
        if (['Orders', 'Dispatch', 'Deliveries'].includes(activeSection)) {
          return (
            <LiveManufacturerOrdersPanel
              session={session}
              section={activeSection}
              units={locations}
              currentExpiryLeadDays={business?.expiryAlertLeadDays ?? null}
            />
          );
        }
        if (activeSection === 'Credit') return <LiveManufacturerCreditPanel session={session} businessStatus={business?.status} />;
      }

      if (type === 'retailer') {
        if (!user.businessId) {
          return (
            <StaffPermissionNotice
              title="Complete your business profile first"
              message={
                isOwner
                  ? 'Create your business profile to browse suppliers and place wholesale orders.'
                  : 'Ask your business owner to complete organization setup.'
              }
              actionLabel={isOwner ? 'Open Business Profile' : 'Back to Overview'}
              onAction={() => navigateSection(isOwner ? 'Business Profile' : 'Overview')}
            />
          );
        }
        if (activeSection === 'Credit') return <LiveRetailerCreditPanel session={session} />;
        if (activeSection === 'My Orders') {
          return (
            <LiveRetailerOrdersPanel
              key="orders"
              session={session}
              mode="orders"
              recentOrderNotice={recentOrderNotice}
              onDismissOrderNotice={() => setRecentOrderNotice(null)}
            />
          );
        }
        if (activeSection === 'Track Delivery') return <LiveRetailerOrdersPanel key="tracking" session={session} mode="tracking" />;

        if (['Browse Products', 'Saved Suppliers', 'My Cart'].includes(activeSection)) {
          if (businessQuery.isLoading) return <LoadingPanel />;
          if (businessQuery.isError || !business) {
            return <ErrorPanel message={getErrorText(businessQuery.error)} />;
          }
          if (business.status !== 'approved') {
            const approvalDetail =
              business.status === 'rejected'
                ? 'Your retailer business verification was rejected. Update your Business Profile and Compliance records so a platform administrator can re-review your account.'
                : business.status === 'suspended'
                  ? 'Your retailer business is currently suspended. Marketplace discovery and cart checkout are restricted until reactivated by a platform administrator.'
                  : 'Your retailer business is currently pending administrator approval. Marketplace discovery, supplier browsing, and cart checkout unlock once your profile and compliance records are approved.';
            return (
              <div className="workspace-content">
                <section className="workspace-card">
                  <div className="workspace-card-heading">
                    <div>
                      <p className="eyebrow eyebrow-dark">Marketplace access</p>
                      <h2>{activeSection} requires business approval</h2>
                    </div>
                    <span className={`business-status status-${business.status}`}>
                      {formatStatus(business.status)}
                    </span>
                  </div>
                  <div className={business.status === 'pending_review' ? 'review-notice' : 'form-feedback error'}>
                    {approvalDetail}
                  </div>
                  <div className="mfg-quick-actions mfg-spaced-notice">
                    <button type="button" className="button button-primary" onClick={() => navigateSection('Compliance')}>
                      Open Compliance
                    </button>
                    <button type="button" className="button button-secondary" onClick={() => navigateSection('Business Profile')}>
                      {isOwner ? 'Review Business Profile' : 'View Business Profile'}
                    </button>
                    <button type="button" className="button button-ghost" onClick={() => navigateSection('Overview')}>
                      Back to Overview
                    </button>
                  </div>
                </section>
              </div>
            );
          }
        }

        const isRetailerApproved = business?.status === 'approved';
        if (activeSection === 'Browse Products') {
          return (
            <LiveRetailerBrowsePanel
              session={session}
              isApproved={isRetailerApproved}
              initialManufacturerId={selectedSupplierId}
              onOpenCart={() => navigateSection('My Cart')}
            />
          );
        }
        if (activeSection === 'Saved Suppliers') {
          return (
            <LiveRetailerSuppliersPanel
              session={session}
              isApproved={isRetailerApproved}
              onBrowseSupplier={(id) => {
                setSelectedSupplierId(id);
                navigateSection('Browse Products');
              }}
            />
          );
        }
        if (activeSection === 'My Cart') {
          return (
            <LiveRetailerCartPanel
              session={session}
              branches={locations}
              isApproved={isRetailerApproved}
              onBrowseProducts={() => navigateSection('Browse Products')}
              onOpenBranches={() => navigateSection('Branches')}
              onOrderCreated={(orderNumber) => {
                setRecentOrderNotice(`Order ${orderNumber} submitted cleanly.`);
                setActiveSection('My Orders');
              }}
            />
          );
        }
      }
    }

    if (demoMode) {
      if (type === 'retailer' && activeSection === 'Browse Products') {
        return <RetailerBrowsePanel session={session} onOpenCart={() => setActiveSection('My Cart')} />;
      }
      if (type === 'retailer' && activeSection === 'Saved Suppliers') {
        return <RetailerSavedSuppliersPanel session={session} onBrowseProducts={() => setActiveSection('Browse Products')} />;
      }
      if (type === 'manufacturer' && activeSection === 'Products') {
        return <ManufacturerProductsPanel session={session} />;
      }
      if (type === 'manufacturer' && activeSection === 'Inventory') {
        return <ManufacturerInventoryPanel session={session} />;
      }
      if (type === 'manufacturer' && ['Orders', 'Dispatch', 'Deliveries'].includes(activeSection)) {
        return <ManufacturerOrdersPanel session={session} section={activeSection} />;
      }
      if (type === 'retailer' && activeSection === 'My Cart') {
        return <RetailerCartPanel session={session} onBrowseProducts={() => setActiveSection('Browse Products')} />;
      }
      if (type === 'retailer' && activeSection === 'My Orders') {
        return <RetailerOrdersPanel session={session} mode="orders" />;
      }
      if (type === 'retailer' && activeSection === 'Track Delivery') {
        return <RetailerOrdersPanel session={session} mode="tracking" />;
      }
    }

    return <FeatureMessage title={`${activeSection} is unavailable`} message="Switch to a supported workspace view." />;
  })();

  const sidebarRoleLabel = type === 'manufacturer'
    ? isOwner ? 'Manufacturer Owner' : 'Manufacturer Staff'
    : isOwner ? 'Retailer Owner' : 'Retailer Staff';
  const readOnlySections: WorkspaceSection[] = ['Production units', 'Branches', 'Business Profile'];

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <span className="workspace-brand-copy"><small>{sidebarRoleLabel}</small><strong>DairyLink</strong></span>
        </a>
        {isDemoUser ? (
          <div className="staff-sidebar-badge">
            <span>Read-only demo mode</span>
          </div>
        ) : !isOwner ? (
          <div className="staff-sidebar-badge">
            <span>Staff operational mode</span>
          </div>
        ) : null}
        <nav className="workspace-nav" aria-label={`${type} workspace navigation`}>
          {sections.map((section) => {
            const isReadOnlySection = (isDemoUser && section !== 'Overview') || (!isOwner && readOnlySections.includes(section));
            return (
              <button
                key={section}
                type="button"
                className={`workspace-nav-item ${activeSection === section ? 'active' : ''}`}
                aria-current={activeSection === section ? 'page' : undefined}
                onClick={() => navigateSection(section)}
              >
                <WorkspaceNavIcon section={section} />
                <span className="workspace-nav-label">{section}</span>
                {section === 'Notifications' && !demoMode && (unreadNotificationsQuery.data?.unreadCount ?? 0) > 0 && (
                  <span className="admin-nav-count tabular-nums">{unreadNotificationsQuery.data?.unreadCount}</span>
                )}
                {isReadOnlySection && (
                  <span className="workspace-nav-lock" title={isDemoUser ? 'Read-only demo' : 'Read-only for staff'} aria-label="Read-only">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <rect x="3.5" y="7.5" width="9" height="6" rx="1.5" />
                      <path d="M5.5 7.5V5.5a2.5 2.5 0 0 1 5 0v2" strokeLinecap="round" />
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="workspace-user">
          <div className="workspace-user-head">
            <strong>{user.fullName}</strong>
            <span className={`workspace-role-chip ${!isOwner || isDemoUser ? 'workspace-role-chip-staff' : ''}`}>
              {isDemoUser ? 'Demo' : isOwner ? 'Owner' : 'Staff'}
            </span>
          </div>
          <span>{user.email}</span>
          <SessionLogoutActions
            accessToken={session.accessToken}
            isDemo={isDemoUser}
            onSignedOut={() => queryClient.clear()}
          />
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <p className="eyebrow">{sidebarRoleLabel} workspace</p>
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
          <div className="workspace-topbar-meta">
            <span className={`dl-badge ${isOwner ? 'dl-badge-neutral' : 'dl-badge-approved'}`}>
              {formatStatus(user.role)}
            </span>
            {isDemoUser && <span className="dl-badge dl-badge-neutral">Read-only demo</span>}
            {!isOwner && !isDemoUser && <span className="dl-badge dl-badge-neutral">Read-only settings</span>}
            {business && <span className={`business-status status-${business.status}`}>{formatStatus(business.status)}</span>}
          </div>
        </header>
        <EmailVerificationBanner user={user} />
        {!demoMode && isDemoUser && (
          <div className="demo-mode-banner" role="status">
            <strong>READ-ONLY DEMO</strong>
            <span>Exploring fictional dairy showcase data. Modifying records, files, staff, or passwords is disabled.</span>
          </div>
        )}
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
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [confirmPasswordValue, setConfirmPasswordValue] = useState('');

  const hasValidLength = newPasswordValue.length >= 12 && newPasswordValue.length <= 72;
  const hasLetter = /[A-Za-z]/.test(newPasswordValue);
  const hasNumber = /[0-9]/.test(newPasswordValue);
  const passwordsMatch = newPasswordValue.length > 0 && newPasswordValue === confirmPasswordValue;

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
      await signOut().catch(() => undefined);
      queryClient.clear();
      setFeedback({ type: 'success', message: 'Password updated. Redirecting to sign in…' });
      window.location.assign('/login?passwordChanged=1');
    } catch (error) {
      setFeedback({ type: 'error', message: getErrorText(error) });
      setIsSaving(false);
    }
  }

  return (
    <AuthSplitShell
      eyebrow="Account security"
      title="Change your temporary password"
      subtitle="Your business administrator requires a password change before you continue."
      asideEyebrow="Workspace Protection"
      asideTitle="Keep your organization’s operations secure."
      asideDescription="Staff and invited team members rotate their temporary password on first sign-in before accessing business records."
      asideHighlights={[
        {
          title: 'Strong credential standard',
          description: 'Use 12–72 characters combining letters and numbers.',
        },
        {
          title: 'Immediate workspace access',
          description: 'Your session unlocks your assigned workspace right after update.',
        },
      ]}
    >
      <div className="dl-notice dl-notice-sage auth-security-banner auth-security-meta">
        <div>
          <span>Signed in as</span>
          <strong>{session.user.email}</strong>
        </div>
        <span className="dl-badge dl-badge-approved">{formatStatus(session.user.role)}</span>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="form-field">
          <span>Current password</span>
          <div className="password-input-wrap">
            <input name="currentPassword" type={showCurrent ? 'text' : 'password'} autoComplete="current-password" required />
            <PasswordVisibilityToggle
              visible={showCurrent}
              onToggle={() => setShowCurrent((prev) => !prev)}
              label="current password"
            />
          </div>
        </label>
        <label className="form-field">
          <span>New password</span>
          <div className="password-input-wrap">
            <input
              name="newPassword"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,72}"
              value={newPasswordValue}
              onChange={(event) => setNewPasswordValue(event.target.value)}
              required
            />
            <PasswordVisibilityToggle
              visible={showNew}
              onToggle={() => setShowNew((prev) => !prev)}
              label="new password"
            />
          </div>
          <small>12–72 characters, with at least one letter and one number.</small>
        </label>
        <label className="form-field">
          <span>Confirm new password</span>
          <div className="password-input-wrap">
            <input
              name="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              value={confirmPasswordValue}
              onChange={(event) => setConfirmPasswordValue(event.target.value)}
              required
            />
            <PasswordVisibilityToggle
              visible={showConfirm}
              onToggle={() => setShowConfirm((prev) => !prev)}
              label="confirm new password"
            />
          </div>
        </label>

        <ul className="pwd-checklist" aria-label="Password requirements">
          <li className={hasValidLength ? 'met' : ''}>12 to 72 characters</li>
          <li className={hasLetter ? 'met' : ''}>At least one letter</li>
          <li className={hasNumber ? 'met' : ''}>At least one number</li>
          <li className={passwordsMatch ? 'met' : ''}>Passwords match</li>
        </ul>

        {feedback && (
          <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
            {feedback.message}
          </p>
        )}
        <button className="button button-primary button-large registration-submit" type="submit" disabled={isSaving}>
          {isSaving ? 'Updating…' : 'Update password'}
        </button>
      </form>
    </AuthSplitShell>
  );
}

function WorkspaceNavIcon({ section }: { section: WorkspaceSection }) {
  const common = { viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, 'aria-hidden': true as const };
  switch (section) {
    case 'Overview':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <rect x="3" y="3" width="6" height="6" rx="1.5" />
          <rect x="11" y="3" width="6" height="6" rx="1.5" />
          <rect x="3" y="11" width="6" height="6" rx="1.5" />
          <rect x="11" y="11" width="6" height="6" rx="1.5" />
        </svg>
      );
    case 'Products':
    case 'Browse Products':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M4 6.5 10 3l6 3.5v7L10 17l-6-3.5v-7Z" strokeLinejoin="round" />
          <path d="M10 10v7M10 10l6-3.5M10 10 4 6.5" strokeLinejoin="round" />
        </svg>
      );
    case 'Inventory':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M4 5.5h12M4 10h12M4 14.5h8" strokeLinecap="round" />
        </svg>
      );
    case 'Orders':
    case 'My Orders':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <rect x="4" y="3.5" width="12" height="13" rx="2" />
          <path d="M7 8h6M7 11.5h4" strokeLinecap="round" />
        </svg>
      );
    case 'Dispatch':
    case 'Deliveries':
    case 'Track Delivery':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M2.5 6h9v7.5h-9V6Zm9 2.5h3l2.5 2.5v2.5h-5.5v-5Z" strokeLinejoin="round" />
          <circle cx="6" cy="15" r="1.4" />
          <circle cx="14.5" cy="15" r="1.4" />
        </svg>
      );
    case 'Production units':
    case 'Branches':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
        </svg>
      );
    case 'My Cart':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M3 4.5h2l1.8 7.5h7.8l1.4-5H6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="8" cy="15.5" r="1.2" />
          <circle cx="14" cy="15.5" r="1.2" />
        </svg>
      );
    case 'Saved Suppliers':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M10 16.5s-6-3.7-6-8.3A3.5 3.5 0 0 1 10 5.8a3.5 3.5 0 0 1 6 2.4c0 4.6-6 8.3-6 8.3Z" strokeLinejoin="round" />
        </svg>
      );
    case 'Business Profile':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <circle cx="10" cy="7" r="3" />
          <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" strokeLinecap="round" />
        </svg>
      );
    case 'Credit':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <rect x="2.5" y="5" width="15" height="10" rx="2" />
          <path d="M2.5 8.5h15" />
        </svg>
      );
    case 'Compliance':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M10 2.5 16 5v4.5c0 4-2.5 6.8-6 8-3.5-1.2-6-4-6-8V5l6-2.5Z" strokeLinejoin="round" />
          <path d="m7.5 10 1.8 1.8 3.4-3.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'Team & Staff':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <circle cx="7.5" cy="7" r="2.5" />
          <path d="M3 16a4.5 4.5 0 0 1 9 0" strokeLinecap="round" />
          <circle cx="14" cy="7.5" r="2" />
          <path d="M13 15.5a3.5 3.5 0 0 1 4.5-3" strokeLinecap="round" />
        </svg>
      );
    case 'Complaints':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M10 3.5 17 16H3L10 3.5Z" strokeLinejoin="round" />
          <path d="M10 8.5v3.5M10 14h.01" strokeLinecap="round" />
        </svg>
      );
    case 'Notifications':
      return (
        <svg className="workspace-nav-svg" {...common}>
          <path d="M6 8a4 4 0 1 1 8 0c0 3 1.5 4.5 1.5 4.5H4.5S6 11 6 8Z" strokeLinejoin="round" />
          <path d="M8.5 15a1.5 1.5 0 0 0 3 0" strokeLinecap="round" />
        </svg>
      );
  }
}

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatStatus(status: string): string {
  return status.replace(/_/g, ' ');
}
