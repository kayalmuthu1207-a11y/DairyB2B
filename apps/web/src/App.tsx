import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchHealth, registerAccount } from './lib/api';
import {
  AdminWorkspacePage,
  DeliveryPartnerPage,
  LoginPage,
  RoleWorkspacePage,
  WorkspaceChoicePage,
} from './Workspace';

const platformSteps = [
  {
    id: '01',
    title: 'Create a buyer profile',
    description: 'Retailers register branches and set their procurement needs in a structured, business-ready workflow.',
  },
  {
    id: '02',
    title: 'Discover verified suppliers',
    description: 'Search trusted dairy manufacturers by product, category, city, and state without exposing unsupported delivery coverage claims.',
  },
  {
    id: '03',
    title: 'Place orders with confidence',
    description: 'Review pricing tiers, delivery charges, and order snapshots before final submission with explicit payment and fulfilment context.',
  },
  {
    id: '04',
    title: 'Track fulfilment in real time',
    description: 'Manufacturers and retailers keep status visibility across accepted, reserved, dispatch, and delivery milestones.',
  },
];

const manufacturerHighlights = [
  'Publish dairy products with variant-level pricing and MOQ rules',
  'Manage multiple production units with unit-specific inventory visibility',
  'Review incoming orders, select fulfilment units, and coordinate dispatch',
  'Track batch and expiry information before allocation and dispatch',
];

const retailerHighlights = [
  'Browse verified manufacturers and product catalogues by category and location',
  'Compare pricing tiers and understand delivery conditions before checkout',
  'Create branch-specific orders with clear order snapshots and payment methods',
  'Follow order progress from submission to delivery and complaint resolution',
];

const capabilityCards = [
  {
    title: 'Verified marketplace',
    text: 'Business verification and role-aware access keep the network trustworthy and operationally disciplined.',
  },
  {
    title: 'Batch-aware inventory',
    text: 'Production-unit inventories support expiry visibility, stock movement history, and reservation controls.',
  },
  {
    title: 'Wholesale pricing',
    text: 'Manufacturers can define quantity-based tiers while preserving historical order snapshots and terms.',
  },
  {
    title: 'Fulfilment clarity',
    text: 'A single-unit allocation model plus status history keeps dispatch, delivery, and completion visible to both parties.',
  },
];

function App() {
  const route = window.location.pathname.replace(/\/+$/, '') || '/';

  if (route === '/dashboard') {
    return <DashboardView />;
  }

  if (route === '/join') {
    return <RegistrationView />;
  }

  if (route === '/login') {
    return <LoginPage />;
  }

  if (route === '/workspace') {
    return <WorkspaceChoicePage />;
  }

  if (route === '/manufacturer') {
    return <RoleWorkspacePage type="manufacturer" />;
  }

  if (route === '/retailer') {
    return <RoleWorkspacePage type="retailer" />;
  }

  if (route === '/delivery') {
    return <DeliveryPartnerPage />;
  }

  if (route === '/admin') {
    return <AdminWorkspacePage />;
  }

  return <HomePage />;
}

function HomePage() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="container nav-shell">
          <a className="brand-wrap" href="/" aria-label="DairyLink home">
            <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
            <div>
              <span className="brand-tag">DairyLink</span>
            </div>
          </a>

          <nav id="landing-mobile-navigation" className={`top-nav ${mobileNavOpen ? 'mobile-open' : ''}`} aria-label="Main navigation">
            <a href="/">Home</a>
            <a href="#platform">Platform</a>
            <a href="#how-it-works">How it works</a>
            <a href="#manufacturers">Manufacturers</a>
            <a href="#retailers">Retailers</a>
            <a href="#capabilities">Capabilities</a>
            <a href="/join">Join DairyLink</a>
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="mobile-menu-button"
              aria-expanded={mobileNavOpen}
              aria-controls="landing-mobile-navigation"
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              {mobileNavOpen ? 'Close' : 'Menu'}
            </button>
            <a className="button button-secondary" href="/workspace">
              Open dashboard
            </a>
            <a className="button button-primary" href="/join">Join DairyLink</a>
          </div>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="container hero-content">
            <div className="hero-copy">
              <p className="eyebrow eyebrow-on-photo">India's B2B dairy network</p>
              <h1>Building a Smarter Dairy Supply Chain.</h1>
              <p className="hero-subtext">
                DairyLink brings manufacturers and retailers together to make wholesale dairy procurement more direct, clear, and dependable.
              </p>
              <div className="cta-row">
                <a className="button button-primary button-large" href="#platform">
                  Explore the Platform
                </a>
                <a className="button button-secondary button-large" href="/workspace">
                  Open dashboard
                </a>
              </div>
              <p className="hero-note">For dairy manufacturers and retailers across India</p>
            </div>
          </div>
        </section>

        <section className="section intro-section" id="platform">
          <div className="container section-inner split-layout">
            <div>
              <p className="eyebrow eyebrow-dark">Platform introduction</p>
              <h2>Designed for modern dairy commerce.</h2>
            </div>
            <div>
              <p className="section-copy">
                DairyLink brings together dairy manufacturers and retailers in one operational platform for product discovery,
                pricing, fulfilment visibility, and inventory coordination. It brings clarity to a traditionally fragmented supply chain,
                while keeping the experience professional, simple, and commercially reliable.
              </p>
            </div>
          </div>
        </section>

        <section className="section steps-section" id="how-it-works">
          <div className="container">
            <div className="section-heading">
              <p className="eyebrow eyebrow-dark">How it works</p>
              <h2>Simplifying procurement from source to store.</h2>
            </div>

            <div className="step-grid">
              {platformSteps.map((step) => (
                <article key={step.id} className="step-card">
                  <span className="step-number">{step.id}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section audience-section" id="manufacturers">
          <div className="container audience-grid">
            <div className="content-panel">
              <p className="eyebrow eyebrow-dark">For manufacturers</p>
              <h2>Operate production, pricing, and fulfilment with clarity.</h2>
              <ul>
                {manufacturerHighlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="visual-panel visual-panel-green">
              <div className="visual-header">
                <span className="visual-badge">For manufacturers</span>
                <span className="visual-pill">Product catalogue</span>
              </div>
              <div className="catalogue-visual">
                <div className="catalogue-title"><span>Product range</span><span className="catalogue-mark">•••</span></div>
                <div className="catalogue-item"><span className="catalogue-icon milk-icon">M</span><span><strong>Fresh milk</strong><small>Product details &amp; pricing</small></span><span className="catalogue-arrow">↗</span></div>
                <div className="catalogue-item"><span className="catalogue-icon curd-icon">C</span><span><strong>Curd &amp; yoghurt</strong><small>Product details &amp; pricing</small></span><span className="catalogue-arrow">↗</span></div>
                <div className="catalogue-item"><span className="catalogue-icon paneer-icon">P</span><span><strong>Paneer &amp; cheese</strong><small>Product details &amp; pricing</small></span><span className="catalogue-arrow">↗</span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="section audience-section inverse" id="retailers">
          <div className="container audience-grid reversed">
            <div className="visual-panel visual-panel-ivory">
              <div className="visual-header">
                <span className="visual-badge">For retailers</span>
                <span className="visual-pill">A clearer order journey</span>
              </div>
              <div className="order-journey">
                <div className="journey-heading"><span>Procurement, made simpler</span><span className="journey-menu">•••</span></div>
                <div className="journey-line">
                  <div className="journey-step"><span className="journey-check">✓</span><span><strong>Find products</strong><small>Explore supplier catalogues</small></span></div>
                  <i />
                  <div className="journey-step"><span className="journey-check">2</span><span><strong>Review your order</strong><small>See pricing and terms</small></span></div>
                  <i />
                  <div className="journey-step"><span className="journey-check journey-last">3</span><span><strong>Follow fulfilment</strong><small>Stay informed as it moves</small></span></div>
                </div>
              </div>
            </div>

            <div className="content-panel">
              <p className="eyebrow eyebrow-dark">For retailers</p>
              <h2>Procure from trusted suppliers with full visibility.</h2>
              <ul>
                {retailerHighlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="section features-section" id="capabilities">
          <div className="container">
            <div className="section-heading centered">
              <p className="eyebrow eyebrow-dark">Platform capabilities</p>
              <h2>Built for trusted, scalable dairy operations.</h2>
            </div>

            <div className="feature-grid">
              {capabilityCards.map((card) => (
                <article key={card.title} className="feature-card">
                  <div className="feature-icon" aria-hidden="true">
                    <span />
                  </div>
                  <h3>{card.title}</h3>
                  <p>{card.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section trust-section" aria-labelledby="trust-heading">
          <div className="container trust-grid">
            <div>
              <p className="eyebrow eyebrow-dark">Trust and transparency</p>
              <h2 id="trust-heading">Clear records at every stage of the transaction.</h2>
            </div>
            <div className="trust-content">
              <p>
                DairyLink is designed around verified business profiles, role-based access, and traceable order records.
                Verification status determines marketplace participation, while order and payment histories remain independently visible to the relevant parties.
              </p>
              <a className="text-link" href="/join">Create a business account <span aria-hidden="true">→</span></a>
            </div>
          </div>
        </section>

        <section className="section final-cta-section">
          <div className="container final-cta-box">
            <div>
              <p className="eyebrow eyebrow-dark">DairyLink</p>
              <h2>Ready to strengthen your dairy supply network?</h2>
            </div>
            <div className="cta-row final-row">
              <a className="button button-primary button-large" href="#platform">
                Explore the Platform
              </a>
              <a className="button button-secondary button-large" href="#how-it-works">See how it works</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <a className="brand-wrap" href="/" aria-label="DairyLink home">
              <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
              <span className="brand-tag">DairyLink</span>
            </a>
            <p>Connecting dairy manufacturers directly to retailers across India.</p>
          </div>
          <nav className="footer-links" aria-label="Product navigation">
            <strong>Product</strong>
            <a href="#platform">Platform</a>
            <a href="#how-it-works">How it works</a>
            <a href="#capabilities">Capabilities</a>
          </nav>
          <nav className="footer-links" aria-label="Workspace navigation">
            <strong>Workspaces</strong>
            <a href="/manufacturer">Manufacturer</a>
            <a href="/retailer">Retailer</a>
            <a href="/login">Sign in</a>
          </nav>
          <div className="footer-contact">
            <strong>Contact</strong>
            <span>hello@dairylink.example</span>
            <span>India</span>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} DairyLink. Portfolio demonstration; not a live marketplace.</span>
          <a href="https://commons.wikimedia.org/wiki/File:Bottled_Milk_ready_for_delivery_to_the_Shops_in_the_Arla_Factory_-_geograph.org.uk_-_5832226.jpg" target="_blank" rel="noreferrer">
            Hero photo: Chris Reynolds, CC BY-SA 2.0
          </a>
        </div>
      </footer>
    </div>
  );
}

function RegistrationView() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string; href?: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const password = String(formData.get('password') ?? '');
    const confirmPassword = String(formData.get('confirmPassword') ?? '');
    const role = formData.get('role');

    if (password !== confirmPassword) {
      setFeedback({ type: 'error', message: 'The passwords do not match.' });
      return;
    }

    if (role !== 'manufacturer_owner' && role !== 'retailer_owner') {
      setFeedback({ type: 'error', message: 'Choose a valid DairyLink account type.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const account = await registerAccount({
        fullName: String(formData.get('fullName') ?? '').trim(),
        email: String(formData.get('email') ?? '').trim(),
        phone: String(formData.get('phone') ?? '').trim(),
        role,
        password,
      });
      setFeedback({
        type: 'success',
        message: `Your DairyLink account was created for ${account.email}. Business profile setup is not part of this form.`,
        href: role === 'manufacturer_owner' ? '/manufacturer' : '/retailer',
      });
      form.reset();
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Account registration failed. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="registration-page">
      <header className="landing-header">
        <div className="container nav-shell">
          <a className="brand-wrap" href="/" aria-label="DairyLink home">
            <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
            <span className="brand-tag">DairyLink</span>
          </a>
          <div className="nav-actions">
            <a className="button button-secondary" href="/">Back to home</a>
          </div>
        </div>
      </header>

      <main className="registration-main">
        <div className="registration-intro">
          <p className="eyebrow eyebrow-dark">Join DairyLink</p>
          <h1>Create your account</h1>
          <p>Set up an account as a dairy manufacturer or retailer to get started with DairyLink.</p>
          <p className="registration-note">This creates your user account. Business profile setup is not included in this form.</p>
        </div>

        <form className="registration-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Full name</span>
            <input name="fullName" type="text" autoComplete="name" required maxLength={120} />
          </label>

          <label className="form-field">
            <span>Work email</span>
            <input name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>

          <label className="form-field">
            <span>Phone number <small>(optional)</small></span>
            <input name="phone" type="tel" autoComplete="tel" maxLength={32} />
          </label>

          <label className="form-field">
            <span>I am joining as</span>
            <select name="role" defaultValue="retailer_owner" required>
              <option value="retailer_owner">Retailer</option>
              <option value="manufacturer_owner">Dairy manufacturer</option>
            </select>
          </label>

          <label className="form-field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,72}"
              title="Use 12 to 72 characters, including at least one letter and one number."
              required
            />
            <small>Use 12–72 characters, with at least one letter and one number.</small>
          </label>

          <label className="form-field">
            <span>Confirm password</span>
            <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required />
          </label>

          {feedback && (
            <>
              <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
                {feedback.message}
              </p>
              {feedback.href && <a className="button button-secondary" href={feedback.href}>Open your workspace</a>}
            </>
          )}

          <button type="submit" className="button button-primary button-large registration-submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="registration-footer">
          Already have an account? <a href="/login">Sign in</a>
        </p>
      </main>
    </div>
  );
}

function DashboardView() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: false,
  });

  const statusText = isLoading ? 'Checking…' : isError ? 'Unavailable' : data?.status ?? 'Unknown';
  const statusTone = isError || (!isLoading && data?.status !== 'ok')
    ? 'status-negative'
    : isLoading
      ? 'status-pending'
      : 'status-positive';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <div>
            <p className="eyebrow">Procurement workspace</p>
            <h1>DairyLink</h1>
        </div>
        </a>

        <nav className="nav" aria-label="Main navigation">
          <span className="nav-item active" aria-current="page"><span className="nav-dot" aria-hidden="true" />Overview</span>
        </nav>

        <div className="sidebar-card">
          <p className="eyebrow">API connection</p>
          <div className={`status-pill ${statusTone}`}>
            <span className="status-indicator" aria-hidden="true" />
            {statusText}
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <p className="eyebrow">Workspace</p>
            <h2>Welcome to DairyLink</h2>
            <p className="topbar-description">Your dairy procurement workspace, all in one place.</p>
          </div>

          <div className="topbar-actions">
            <a className="button button-secondary" href="/">
              Back to home
            </a>
            <button type="button" className="button button-primary" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? 'Checking…' : 'Check connection'}
            </button>
          </div>
        </header>

        <section className="dashboard-content">
          <div className="panel health-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Connection</p>
                <h3>Platform status</h3>
              </div>
            </div>

            <div className="health-card">
              <div className={`status-pill ${statusTone} large`}>
                <span className="status-indicator" aria-hidden="true" />
                {statusText}
              </div>

              <div className="health-metadata">
                <div>
                  <span className="meta-label">Service</span>
                  <strong>{isLoading ? 'Checking…' : data?.service ?? 'Unknown'}</strong>
                </div>
                <div>
                  <span className="meta-label">Database</span>
                  <strong>{isLoading ? 'Checking…' : data?.database ?? 'Unknown'}</strong>
                </div>
                <div>
                  <span className="meta-label">Updated</span>
                  <strong>{isLoading ? '—' : data?.timestamp ? new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</strong>
                </div>
              </div>
            </div>

            <div className="connection-message" aria-live="polite">
              {isLoading && <p>Waiting for the API health check…</p>}
              {isError && (
                <>
                  <p className="error-title">We couldn’t reach the API.</p>
                  <p className="error-body">
                    {error instanceof Error ? error.message : 'Start the NestJS API and PostgreSQL to continue.'}
                  </p>
                </>
              )}
              {!isLoading && !isError && data?.status === 'ok' && <p className="success-body">The platform API is responding normally.</p>}
              {!isLoading && !isError && data?.status !== 'ok' && (
                <p className="error-body">The API is responding, but its health status is {statusText}.</p>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
