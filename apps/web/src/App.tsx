import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuthSplitShell, PasswordVisibilityToggle } from './components/AuthShell';
import {
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './components/AuthRecoveryPages';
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
    key: 'verified',
    title: 'Verified marketplace',
    text: 'Business verification and role-aware access keep the network trustworthy and operationally disciplined.',
  },
  {
    key: 'batch',
    title: 'Batch-aware inventory',
    text: 'Production-unit inventories support expiry visibility, stock movement history, and reservation controls.',
  },
  {
    key: 'pricing',
    title: 'Wholesale pricing',
    text: 'Manufacturers can define quantity-based tiers while preserving historical order snapshots and terms.',
  },
  {
    key: 'fulfilment',
    title: 'Fulfilment clarity',
    text: 'A single-unit allocation model plus status history keeps dispatch, delivery, and completion visible to both parties.',
  },
];

const supplyChainPillars = [
  {
    role: 'Manufacturers',
    badge: 'Source & production',
    summary: 'Publish verified dairy catalogues, set MOQ and wholesale tiers, manage production units, and reserve batches FEFO.',
    href: '/manufacturer',
    cta: 'Manufacturer workspace',
  },
  {
    role: 'DairyLink',
    badge: 'Coordination layer',
    summary: 'Connects approved organizations with role-scoped access, clear order snapshots, and traceable fulfilment milestones.',
    href: '/workspace',
    cta: 'Explore workspaces',
  },
  {
    role: 'Retailers',
    badge: 'Store procurement',
    summary: 'Discover verified suppliers, compare tier pricing, check out per retail branch, and follow delivery status updates.',
    href: '/retailer',
    cta: 'Retailer portal',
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

  if (route === '/forgot-password') {
    return <ForgotPasswordPage />;
  }

  if (route === '/reset-password') {
    return <ResetPasswordPage />;
  }

  if (route === '/verify-email') {
    return <VerifyEmailPage />;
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

function CapabilityIcon({ type }: { type: string }) {
  const props = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, 'aria-hidden': true as const };
  switch (type) {
    case 'verified':
      return (
        <svg {...props}>
          <path d="M12 3 19 6v5.5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6l7-3Z" strokeLinejoin="round" />
          <path d="m9 12 2.2 2.2L15.5 10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'batch':
      return (
        <svg {...props}>
          <path d="M4.5 7.5 12 3.5l7.5 4v9L12 20.5l-7.5-4v-9Z" strokeLinejoin="round" />
          <path d="M12 11.5v9M12 11.5l7.5-4M12 11.5 4.5 7.5" strokeLinejoin="round" />
        </svg>
      );
    case 'pricing':
      return (
        <svg {...props}>
          <path d="M4 17 9.5 11.5l4 4L20 9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15.5 9H20v4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M3.5 7h10.5v9H3.5V7Zm10.5 3h3.6l2.9 3v3h-6.5v-6Z" strokeLinejoin="round" />
          <circle cx="7.5" cy="17.5" r="1.5" />
          <circle cx="17" cy="17.5" r="1.5" />
        </svg>
      );
  }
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
            <a href="/" onClick={() => setMobileNavOpen(false)}>Home</a>
            <a href="#platform" onClick={() => setMobileNavOpen(false)}>Platform</a>
            <a href="#workflow" onClick={() => setMobileNavOpen(false)}>Workflow</a>
            <a href="#how-it-works" onClick={() => setMobileNavOpen(false)}>How it works</a>
            <a href="#manufacturers" onClick={() => setMobileNavOpen(false)}>Manufacturers</a>
            <a href="#retailers" onClick={() => setMobileNavOpen(false)}>Retailers</a>
            <a href="#capabilities" onClick={() => setMobileNavOpen(false)}>Capabilities</a>
            <a href="/dashboard" onClick={() => setMobileNavOpen(false)}>Health</a>
            <a className="pub-mobile-only-nav" href="/login" onClick={() => setMobileNavOpen(false)}>Sign in</a>
            <a className="pub-mobile-only-nav" href="/workspace" onClick={() => setMobileNavOpen(false)}>Open dashboard</a>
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
            <a className="button button-ghost button-sm pub-signin-link" href="/login">
              Sign in
            </a>
            <a className="button button-secondary" href="/workspace">
              Open dashboard
            </a>
            <a className="button button-primary" href="/join">Join DairyLink</a>
          </div>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="container hero-content hero-split">
            <div className="hero-copy">
              <p className="eyebrow eyebrow-on-photo">India's B2B dairy network</p>
              <h1>Building a Smarter Dairy Supply Chain.</h1>
              <p className="hero-subtext">
                DairyLink brings manufacturers and retailers together to make wholesale dairy procurement more direct, clear, and dependable.
              </p>
              <div className="cta-row">
                <a className="button button-primary button-large" href="/join">
                  Join DairyLink
                </a>
                <a className="button button-secondary button-large" href="/workspace">
                  Open dashboard
                </a>
                <a className="hero-inline-link" href="#platform">
                  Explore the platform <span aria-hidden="true">→</span>
                </a>
              </div>
              <p className="hero-note">For dairy manufacturers and retailers across India · <a href="/login">Sign in to your account</a></p>
            </div>

            <div className="hero-showcase" aria-hidden="true">
              <div className="hero-showcase-card hero-showcase-main">
                <div className="hero-showcase-media">
                  <img src="/assets/products/milko-toned-milk.jpg" alt="" />
                  <span className="hero-showcase-tag">Wholesale Catalogue</span>
                </div>
                <div className="hero-showcase-caption">
                  <strong>Fresh dairy &amp; cultured lines</strong>
                  <span>Tiered wholesale pricing · Batch &amp; expiry visibility</span>
                </div>
              </div>

              <div className="hero-showcase-mini-row">
                <div className="hero-showcase-mini">
                  <img src="/assets/products/freshfields-curd.jpg" alt="" />
                  <span>Curd &amp; Yoghurt</span>
                </div>
                <div className="hero-showcase-mini">
                  <img src="/assets/products/milko-malai-paneer.jpg" alt="" />
                  <span>Paneer &amp; Cheese</span>
                </div>
              </div>

              <div className="hero-flow-pill">
                <span>Manufacturers</span>
                <span aria-hidden="true">→</span>
                <strong>DairyLink</strong>
                <span aria-hidden="true">→</span>
                <span>Retailers</span>
              </div>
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

        <section className="section pub-workflow-section" id="workflow" aria-labelledby="workflow-heading">
          <div className="container">
            <div className="section-heading centered">
              <p className="eyebrow eyebrow-dark">Direct B2B exchange</p>
              <h2 id="workflow-heading">Manufacturers → DairyLink → Retailers</h2>
            </div>

            <div className="pub-workflow-grid">
              {supplyChainPillars.map((pillar, index) => (
                <article key={pillar.role} className={`pub-workflow-card ${index === 1 ? 'pub-workflow-card-center' : ''}`}>
                  <span className="pub-workflow-badge">{pillar.badge}</span>
                  <h3>{pillar.role}</h3>
                  <p>{pillar.summary}</p>
                  <a className="text-link" href={pillar.href}>
                    {pillar.cta} <span aria-hidden="true">→</span>
                  </a>
                </article>
              ))}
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
              <div className="pub-audience-cta">
                <a className="button button-primary" href="/manufacturer">Open Manufacturer Workspace</a>
                <a className="button button-secondary" href="/join">Register as manufacturer</a>
              </div>
            </div>

            <div className="visual-panel visual-panel-green">
              <div className="visual-header">
                <span className="visual-badge">For manufacturers</span>
                <span className="visual-pill">Product catalogue</span>
              </div>
              <div className="catalogue-visual">
                <div className="catalogue-title"><span>Product range</span><span className="catalogue-mark">•••</span></div>
                <div className="catalogue-item">
                  <img className="catalogue-thumb" src="/assets/products/milko-toned-milk.jpg" alt="Fresh milk" />
                  <span><strong>Fresh milk</strong><small>Variant details &amp; wholesale tiers</small></span>
                  <span className="catalogue-arrow">↗</span>
                </div>
                <div className="catalogue-item">
                  <img className="catalogue-thumb" src="/assets/products/freshfields-curd.jpg" alt="Curd and yoghurt" />
                  <span><strong>Curd &amp; yoghurt</strong><small>Batch &amp; expiry tracked units</small></span>
                  <span className="catalogue-arrow">↗</span>
                </div>
                <div className="catalogue-item">
                  <img className="catalogue-thumb" src="/assets/products/milko-malai-paneer.jpg" alt="Paneer and cheese" />
                  <span><strong>Paneer &amp; cheese</strong><small>MOQ rules &amp; FEFO reservation</small></span>
                  <span className="catalogue-arrow">↗</span>
                </div>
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
              <div className="pub-audience-cta">
                <a className="button button-primary" href="/retailer">Open Retailer Portal</a>
                <a className="button button-secondary" href="/join">Register as retailer</a>
              </div>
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
                    <CapabilityIcon type={card.key} />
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
              <div className="pub-trust-links">
                <a className="text-link" href="/join">Create a business account <span aria-hidden="true">→</span></a>
                <a className="text-link" href="/login">Sign in to existing workspace <span aria-hidden="true">→</span></a>
              </div>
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
              <a className="button button-primary button-large" href="/join">
                Create an account
              </a>
              <a className="button button-secondary button-large" href="/workspace">
                Choose workspace
              </a>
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
            <a href="#workflow">Workflow</a>
            <a href="#how-it-works">How it works</a>
            <a href="#capabilities">Capabilities</a>
            <a href="/dashboard">Platform health</a>
          </nav>
          <nav className="footer-links" aria-label="Workspace navigation">
            <strong>Workspaces</strong>
            <a href="/manufacturer">Manufacturer</a>
            <a href="/retailer">Retailer</a>
            <a href="/delivery">Delivery partner</a>
            <a href="/workspace">All workspaces</a>
            <a href="/login">Sign in</a>
            <a href="/join">Join DairyLink</a>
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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
        message: `Your DairyLink account was created for ${account.email}. Check your inbox to verify your email. Business profile setup is not part of this form.`,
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
    <AuthSplitShell
      eyebrow="Join DairyLink"
      title="Create your account"
      subtitle="Set up an account as a dairy manufacturer or retailer to get started with DairyLink."
      asideEyebrow="B2B Onboarding"
      asideTitle="Direct dairy commerce, structured from day one."
      asideDescription="Register your owner account first, then complete your verified business profile and locations inside your workspace."
      asideHighlights={[
        {
          title: 'Account first, business profile next',
          description: 'Submit GSTIN, FSSAI, and plant or branch locations once signed in.',
        },
        {
          title: 'Transparent wholesale terms',
          description: 'MOQ rules, tier pricing, and delivery charges are shown clearly.',
        },
        {
          title: 'Auditable order lifecycle',
          description: 'Track submissions, FEFO reservations, dispatch, and settlement.',
        },
      ]}
      headerAction={{ href: '/login', label: 'Sign in' }}
      footer={
        <p className="registration-footer">
          Already have an account? <a href="/login">Sign in</a>
        </p>
      }
    >
      <p className="auth-inline-note">This creates your user account. Business profile setup is not included in this form.</p>

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="form-field">
          <span>I am joining as</span>
          <div className="role-picker-grid" role="radiogroup" aria-label="Account type">
            <label className="role-picker-option">
              <input type="radio" name="role" value="retailer_owner" defaultChecked required />
              <span className="role-picker-card">
                <span className="role-picker-icon" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M3 8.5h14l-1.2-4.5H4.2L3 8.5Z" strokeLinejoin="round" />
                    <path d="M4.5 8.5V16h11V8.5M8.5 16v-4h3v4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <strong>Retailer</strong>
                <small>Procure from verified dairies</small>
              </span>
            </label>

            <label className="role-picker-option">
              <input type="radio" name="role" value="manufacturer_owner" required />
              <span className="role-picker-card">
                <span className="role-picker-icon" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M3 16.5V9l4.5 2.5V9L12 11.5V4.5h5v12H3Z" strokeLinejoin="round" />
                    <path d="M14.5 8h.01M14.5 11h.01" strokeLinecap="round" />
                  </svg>
                </span>
                <strong>Dairy manufacturer</strong>
                <small>Publish catalogue &amp; dispatch</small>
              </span>
            </label>
          </div>
        </div>

        <label className="form-field">
          <span>Full name</span>
          <input name="fullName" type="text" autoComplete="name" placeholder="Aarav Sharma" required maxLength={120} />
        </label>

        <div className="auth-field-row">
          <label className="form-field">
            <span>Work email</span>
            <input name="email" type="email" autoComplete="email" placeholder="name@company.com" required maxLength={254} />
          </label>

          <label className="form-field">
            <span>Phone number <small>(optional)</small></span>
            <input name="phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" maxLength={32} />
          </label>
        </div>

        <label className="form-field">
          <span>Password</span>
          <div className="password-input-wrap">
            <input
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,72}"
              title="Use 12 to 72 characters, including at least one letter and one number."
              required
            />
            <PasswordVisibilityToggle
              visible={showPassword}
              onToggle={() => setShowPassword((prev) => !prev)}
              label="password"
            />
          </div>
          <small>Use 12–72 characters, with at least one letter and one number.</small>
        </label>

        <label className="form-field">
          <span>Confirm password</span>
          <div className="password-input-wrap">
            <input
              name="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
            />
            <PasswordVisibilityToggle
              visible={showConfirmPassword}
              onToggle={() => setShowConfirmPassword((prev) => !prev)}
              label="confirm password"
            />
          </div>
        </label>

        {feedback && (
          <div className="auth-feedback-stack">
            <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
              {feedback.message}
            </p>
            {feedback.href && (
              <a className="button button-secondary" href={feedback.href}>
                Open your workspace
              </a>
            )}
          </div>
        )}

        <button type="submit" className="button button-primary button-large registration-submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthSplitShell>
  );
}

function DashboardView() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: false,
  });

  const isHealthy = !isLoading && !isError && data?.status === 'ok';
  const isWarning = !isLoading && !isError && data?.status !== 'ok';

  const statusText = isLoading ? 'Checking…' : isError ? 'Unavailable' : data?.status ?? 'Unknown';
  const statusTone = isError
    ? 'status-negative'
    : isLoading || isWarning
      ? 'status-pending'
      : 'status-positive';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand-block" href="/" aria-label="DairyLink home">
          <img className="brand-logo" src="/assets/dairylink-logo.svg" alt="" />
          <div>
            <p className="eyebrow">System telemetry</p>
            <h1>DairyLink</h1>
          </div>
        </a>

        <nav className="nav" aria-label="Main navigation">
          <span className="nav-item active" aria-current="page"><span className="nav-dot" aria-hidden="true" />Platform health</span>
          <a className="nav-item" href="/workspace"><span className="nav-dot" aria-hidden="true" />Workspaces</a>
          <a className="nav-item" href="/delivery"><span className="nav-dot" aria-hidden="true" />Delivery status</a>
          <a className="nav-item" href="/"><span className="nav-dot" aria-hidden="true" />Public home</a>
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
            <p className="eyebrow">Platform health</p>
            <h2>Service &amp; database status</h2>
            <p className="topbar-description">Live connectivity check against the configured DairyLink health endpoint.</p>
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
                <p className="eyebrow eyebrow-dark">Connection telemetry</p>
                <h3>Platform status</h3>
              </div>
              <div className={`status-pill ${statusTone} large`}>
                <span className="status-indicator" aria-hidden="true" />
                {statusText}
              </div>
            </div>

            <div className="health-grid">
              <article className="health-metric-card">
                <span className="meta-label">Service</span>
                <strong>{isLoading ? 'Checking…' : isError ? 'Unavailable' : data?.service ?? 'Unknown'}</strong>
                <small>API runtime identifier</small>
              </article>

              <article className="health-metric-card">
                <span className="meta-label">Database</span>
                <strong>{isLoading ? 'Checking…' : isError ? 'Unavailable' : data?.database ?? 'Unknown'}</strong>
                <small>Configured persistence backend</small>
              </article>

              <article className="health-metric-card">
                <span className="meta-label">Updated</span>
                <strong className="tabular-nums">
                  {isLoading
                    ? 'Checking…'
                    : data?.timestamp
                      ? new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                      : '—'}
                </strong>
                <small>Last health response time</small>
              </article>
            </div>

            <div className="connection-message" aria-live="polite">
              {isLoading && (
                <div className="dl-notice">Waiting for the API health check…</div>
              )}
              {isError && (
                <div className="form-feedback error" role="alert">
                  <strong>We couldn’t reach the API.</strong>{' '}
                  <span>{error instanceof Error ? error.message : 'Start the NestJS API and PostgreSQL to continue.'}</span>
                </div>
              )}
              {isHealthy && (
                <div className="dl-notice dl-notice-sage">
                  The platform API is responding normally.
                </div>
              )}
              {isWarning && (
                <div className="review-notice" role="status">
                  The API is responding, but its reported health status is <strong>{statusText}</strong>.
                </div>
              )}
            </div>
          </div>

          <div className="panel health-links-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow eyebrow-dark">Navigation</p>
                <h3>Continue to DairyLink portals</h3>
              </div>
              <div className="mfg-quick-actions">
                <a className="button button-primary button-sm" href="/login">Sign in</a>
                <a className="button button-secondary button-sm" href="/workspace">Choose workspace</a>
                <a className="button button-ghost button-sm" href="/join">Join DairyLink</a>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
