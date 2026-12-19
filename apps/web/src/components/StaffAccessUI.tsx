import type { AuthSession } from '../lib/api';

type SharedAddress = {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
};

type SharedBusiness = {
  id: string;
  type: 'manufacturer' | 'retailer';
  legalName?: string;
  displayName: string;
  email?: string;
  phone?: string;
  status: string;
  submittedDetails?: string;
  gstin?: string | null;
  fssaiNumber?: string | null;
  registeredAddress?: SharedAddress;
};

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

export function StaffIdentityBanner({
  session,
  workspaceType,
  businessName,
}: {
  session: AuthSession;
  workspaceType: 'manufacturer' | 'retailer';
  businessName?: string;
}) {
  const isStaff = session.user.role === 'manufacturer_staff' || session.user.role === 'retailer_staff';
  if (!isStaff) return null;

  const roleTitle = workspaceType === 'manufacturer' ? 'Manufacturer Staff' : 'Retailer Staff';
  const scopeCopy =
    workspaceType === 'manufacturer'
      ? 'Operational access for catalogue, inventory, and order dispatch. Business profile and new production units require a business owner.'
      : 'Operational access for product browsing, cart checkout, and order tracking. Business profile and new branches require a business owner.';

  return (
    <section className="staff-banner" aria-label="Staff role information">
      <div className="staff-banner-left">
        <span className="staff-banner-icon" aria-hidden="true">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="10" cy="6.5" r="3" />
            <path d="M4.5 16a5.5 5.5 0 0 1 11 0" strokeLinecap="round" />
          </svg>
        </span>
        <div>
          <div className="staff-banner-title-row">
            <strong>{session.user.fullName}</strong>
            <span className="dl-badge dl-badge-approved">{roleTitle}</span>
            {businessName && <span className="dl-badge dl-badge-neutral">{businessName}</span>}
          </div>
          <p>{scopeCopy}</p>
        </div>
      </div>
    </section>
  );
}

export function StaffPermissionNotice({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <section className="staff-restricted-card" role="note">
      <span className="staff-restricted-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
          <rect x="4.5" y="9" width="11" height="8" rx="2" />
          <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
        </svg>
      </span>
      <div className="staff-restricted-body">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      {actionLabel && onAction && (
        <button type="button" className="button button-secondary button-sm" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </section>
  );
}

export function ReadOnlyBusinessOverview({
  business,
  workspaceType,
}: {
  business: SharedBusiness;
  workspaceType: 'manufacturer' | 'retailer';
}) {
  const addr = business.registeredAddress;
  const formattedAddress = addr
    ? [addr.line1, addr.line2, `${addr.city}, ${addr.state} ${addr.postalCode}`].filter(Boolean).join(', ')
    : 'Not provided';

  return (
    <section className="workspace-card">
      <div className="workspace-card-heading mfg-toolbar-wrap">
        <div>
          <p className="eyebrow eyebrow-dark">Read-only business overview</p>
          <h2>Organization details</h2>
        </div>
        <div className="mfg-profile-badges">
          <span className="dl-badge dl-badge-neutral">Read-only staff view</span>
          <span className={`business-status status-${business.status}`}>{formatStatusLabel(business.status)}</span>
        </div>
      </div>

      <div className="staff-restricted-inline">
        <StaffPermissionNotice
          title="Owner-managed profile"
          message="Only a business owner can edit legal details, tax identifiers, or registered address records."
        />
      </div>

      <div className="readonly-section-grid">
        <div className="readonly-card">
          <h3>Identity &amp; contact</h3>
          <dl className="readonly-dl">
            <div>
              <dt>Display name</dt>
              <dd>{business.displayName}</dd>
            </div>
            <div>
              <dt>Legal business name</dt>
              <dd>{business.legalName ?? 'Not provided'}</dd>
            </div>
            <div>
              <dt>Business type</dt>
              <dd style={{ textTransform: 'capitalize' }}>{workspaceType}</dd>
            </div>
            <div>
              <dt>Business email</dt>
              <dd>{business.email ?? 'Not provided'}</dd>
            </div>
            <div>
              <dt>Business phone</dt>
              <dd>{business.phone ?? 'Not provided'}</dd>
            </div>
          </dl>
        </div>

        <div className="readonly-card">
          <h3>Compliance &amp; registered address</h3>
          <dl className="readonly-dl">
            <div>
              <dt>Verification status</dt>
              <dd>
                <span className={`business-status status-${business.status}`}>{formatStatusLabel(business.status)}</span>
              </dd>
            </div>
            <div>
              <dt>GSTIN</dt>
              <dd className="tabular-nums">{business.gstin || 'Not provided'}</dd>
            </div>
            <div>
              <dt>FSSAI number</dt>
              <dd className="tabular-nums">{business.fssaiNumber || 'Not provided'}</dd>
            </div>
            <div>
              <dt>Registered address</dt>
              <dd>{formattedAddress}</dd>
            </div>
            <div>
              <dt>Submitted details</dt>
              <dd>{business.submittedDetails ?? 'Not provided'}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
