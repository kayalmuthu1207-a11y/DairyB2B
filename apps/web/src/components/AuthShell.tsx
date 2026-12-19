import type { ReactNode } from 'react';

type AuthHighlight = {
  title: string;
  description: string;
};

type AuthShellProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  asideEyebrow: string;
  asideTitle: string;
  asideDescription: string;
  asideHighlights?: AuthHighlight[];
  headerAction?: { href: string; label: string };
  footer?: ReactNode;
  children: ReactNode;
};

const defaultHighlights: AuthHighlight[] = [
  {
    title: 'Verified dairy network',
    description: 'Manufacturers and retail buyers operate under reviewed business profiles.',
  },
  {
    title: 'Batch & expiry discipline',
    description: 'Lot-level visibility and FEFO stock workflows built for perishable goods.',
  },
  {
    title: 'Role-scoped workspaces',
    description: 'Dedicated portals for owners, operational staff, and platform administrators.',
  },
];

export function AuthSplitShell({
  eyebrow,
  title,
  subtitle,
  asideEyebrow,
  asideTitle,
  asideDescription,
  asideHighlights = defaultHighlights,
  headerAction,
  footer,
  children,
}: AuthShellProps) {
  return (
    <div className="auth-split-page">
      <aside className="auth-brand-panel" aria-label="DairyLink platform highlights">
        <div className="auth-brand-top">
          <a className="auth-brand-link" href="/" aria-label="DairyLink home">
            <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
            <span className="auth-brand-name">DairyLink</span>
          </a>
        </div>

        <div className="auth-brand-body">
          <p className="eyebrow eyebrow-on-photo">{asideEyebrow}</p>
          <h2 className="auth-aside-title">{asideTitle}</h2>
          <p className="auth-aside-copy">{asideDescription}</p>

          <ul className="auth-highlight-list">
            {asideHighlights.map((item) => (
              <li key={item.title} className="auth-highlight-item">
                <span className="auth-highlight-dot" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3.5 8.5 6.5 11.5 12.5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="auth-brand-bottom">
          <span>B2B Dairy Procurement Network</span>
          <span>India</span>
        </div>
      </aside>

      <div className="auth-form-panel">
        <header className="auth-mobile-header">
          <a className="brand-wrap" href="/" aria-label="DairyLink home">
            <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
            <span className="brand-tag">DairyLink</span>
          </a>
          <div className="auth-header-links">
            {headerAction && (
              <a className="button button-secondary button-sm" href={headerAction.href}>
                {headerAction.label}
              </a>
            )}
            <a className="button button-ghost button-sm" href="/">
              Home
            </a>
          </div>
        </header>

        <div className="auth-desktop-topbar">
          <a className="auth-back-link" href="/">
            <span aria-hidden="true">←</span> Back to home
          </a>
          {headerAction && (
            <a className="button button-secondary button-sm" href={headerAction.href}>
              {headerAction.label}
            </a>
          )}
        </div>

        <main className="auth-form-container">
          <div className="auth-card">
            <div className="auth-card-header">
              <p className="eyebrow eyebrow-dark">{eyebrow}</p>
              <h1>{title}</h1>
              <p className="auth-card-subtitle">{subtitle}</p>
            </div>
            {children}
          </div>
          {footer && <div className="auth-card-footer">{footer}</div>}
        </main>
      </div>
    </div>
  );
}

export function PasswordVisibilityToggle({
  visible,
  onToggle,
  label,
}: {
  visible: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="password-toggle-btn"
      onClick={onToggle}
      aria-label={visible ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={visible}
    >
      {visible ? (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="M3 3l14 14" strokeLinecap="round" />
          <path
            d="M8.5 8.6a2 2 0 0 0 2.9 2.8M6.2 6.3C4.4 7.4 3.1 9 2.5 10c1.3 2.3 4.1 4.5 7.5 4.5 1.3 0 2.6-.3 3.7-.9M10 5.5c3.4 0 6.2 2.2 7.5 4.5-.5.9-1.2 1.8-2.1 2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path
            d="M2.5 10c1.3-2.5 4.1-4.5 7.5-4.5s6.2 2 7.5 4.5c-1.3 2.5-4.1 4.5-7.5 4.5S3.8 12.5 2.5 10Z"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="2.25" />
        </svg>
      )}
    </button>
  );
}
