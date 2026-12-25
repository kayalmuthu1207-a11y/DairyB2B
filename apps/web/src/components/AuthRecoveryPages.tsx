import { useEffect, useState, type FormEvent } from 'react';
import {
  ApiError,
  isDemoRepositoryEnabled,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  signOut,
  signOutAllSessions,
  verifyEmailToken,
  type AuthUser,
} from '../lib/api';
import { AuthSplitShell, PasswordVisibilityToggle } from './AuthShell';

type AuthFeedback = { type: 'error' | 'success'; message: string };

const verificationRequestCache = new Map<
  string,
  Promise<{ success: boolean; emailVerifiedAt: string }>
>();

function verifyTokenOnce(token: string) {
  let promise = verificationRequestCache.get(token);
  if (!promise) {
    promise = verifyEmailToken(token);
    verificationRequestCache.set(token, promise);
  }
  return promise;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    try {
      const response = await requestPasswordReset(email.trim());
      setFeedback({ type: 'success', message: response.message });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to send reset instructions.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthSplitShell
      eyebrow="Account recovery"
      title="Reset your password"
      subtitle="Enter your account email address. If an active account matches, we will send password reset instructions."
      asideEyebrow="Credential Security"
      asideTitle="Short-lived recovery links keep business accounts safe."
      asideDescription="Reset links expire after 30 minutes, work only once, and automatically revoke active sessions when completed."
      headerAction={{ href: '/login', label: 'Sign in' }}
      footer={
        <p className="portal-footer">
          Remembered your password? <a href="/login">Back to sign in</a> ·{' '}
          <a href="/verify-email">Email verification</a>
        </p>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="form-field">
          <span>Account email</span>
          <input
            name="email"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>

        {feedback && (
          <div className="auth-feedback-stack">
            <p
              className={`form-feedback ${feedback.type}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.message}
            </p>
            {feedback.type === 'success' && (
              <a className="button button-secondary" href="/login">
                Return to sign in
              </a>
            )}
          </div>
        )}

        <button
          type="submit"
          className="button button-primary button-large registration-submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Sending instructions…' : 'Send reset instructions'}
        </button>
      </form>
    </AuthSplitShell>
  );
}

export function ResetPasswordPage() {
  const token =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token')?.trim() ?? ''
      : '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetComplete, setIsResetComplete] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);

  const hasValidLength = newPassword.length >= 12 && newPassword.length <= 72;
  const hasLetter = /[A-Za-z]/.test(newPassword);
  const hasNumber = /[0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (!token) {
      setFeedback({ type: 'error', message: 'Reset token is missing from this link.' });
      return;
    }

    if (!hasValidLength || !hasLetter || !hasNumber) {
      setFeedback({
        type: 'error',
        message: 'New password must be 12–72 characters with at least one letter and one number.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', message: 'The new passwords do not match.' });
      return;
    }

    setIsSaving(true);
    try {
      await resetPasswordWithToken(token, newPassword);
      setIsResetComplete(true);
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        type: 'success',
        message:
          'Your password has been reset and existing sessions were signed out. Sign in with your new password.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to reset password. Request a new link.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <AuthSplitShell
      eyebrow="Account recovery"
      title="Set a new password"
      subtitle="Choose a strong password for your DairyLink account. Existing sessions will be signed out once saved."
      asideEyebrow="Password Policy"
      asideTitle="Strong, unique credentials for B2B workspaces."
      asideDescription="After saving a new password, sign in again to obtain a fresh access session."
      headerAction={{ href: '/login', label: 'Sign in' }}
      footer={
        <p className="portal-footer">
          Need another reset link? <a href="/forgot-password">Request password reset</a>
        </p>
      }
    >
      {!token ? (
        <div className="auth-feedback-stack">
          <p className="form-feedback error" role="alert">
            This password reset link is incomplete or missing a verification token.
          </p>
          <a className="button button-primary button-large registration-submit" href="/forgot-password">
            Request a new reset link
          </a>
        </div>
      ) : isResetComplete ? (
        <div className="auth-feedback-stack">
          {feedback && (
            <p className={`form-feedback ${feedback.type}`} role="status">
              {feedback.message}
            </p>
          )}
          <a
            className="button button-primary button-large registration-submit"
            href="/login?passwordChanged=1"
          >
            Continue to sign in
          </a>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>New password</span>
            <div className="password-input-wrap">
              <input
                name="newPassword"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={12}
                maxLength={72}
                required
              />
              <PasswordVisibilityToggle
                visible={showNew}
                onToggle={() => setShowNew((prev) => !prev)}
                label="new password"
              />
            </div>
          </label>

          <label className="form-field">
            <span>Confirm new password</span>
            <div className="password-input-wrap">
              <input
                name="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={72}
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
            <div className="auth-feedback-stack">
              <p className={`form-feedback ${feedback.type}`} role="alert">
                {feedback.message}
              </p>
              <a className="button button-secondary" href="/forgot-password">
                Request a new reset link
              </a>
            </div>
          )}

          <button
            className="button button-primary button-large registration-submit"
            type="submit"
            disabled={isSaving}
          >
            {isSaving ? 'Saving password…' : 'Reset password'}
          </button>
        </form>
      )}
    </AuthSplitShell>
  );
}

export function VerifyEmailPage() {
  const token =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token')?.trim() ?? ''
      : '';
  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'error'>(
    token ? 'verifying' : 'idle',
  );
  const [verifyMessage, setVerifyMessage] = useState(
    token ? 'Verifying your email address…' : '',
  );
  const [resendEmail, setResendEmail] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<AuthFeedback | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;
    setStatus('verifying');
    verifyTokenOnce(token)
      .then((result) => {
        if (cancelled) return;
        setStatus('verified');
        const dateLabel = new Date(result.emailVerifiedAt).toLocaleString();
        setVerifyMessage(`Your email address is verified (${dateLabel}).`);
      })
      .catch((error) => {
        if (cancelled) return;
        setStatus('error');
        setVerifyMessage(
          error instanceof Error
            ? error.message
            : 'This verification link is invalid or has expired.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendFeedback(null);
    setIsResending(true);

    try {
      const response = await resendVerificationEmail(resendEmail.trim());
      setResendFeedback({ type: 'success', message: response.message });
    } catch (error) {
      setResendFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to send verification email.',
      });
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthSplitShell
      eyebrow="Email verification"
      title={token ? 'Confirming your email' : 'Verify your email address'}
      subtitle={
        token
          ? 'Verification links confirm ownership of your account email address and expire after 24 hours.'
          : 'Enter your account email address below if you need a fresh verification link.'
      }
      asideEyebrow="Verified Identity"
      asideTitle="Keep account notifications and recovery reachable."
      asideDescription="Confirmed business emails help protect password resets, order alerts, and compliance communications."
      headerAction={{ href: '/login', label: 'Sign in' }}
      footer={
        <p className="portal-footer">
          Ready to sign in? <a href="/login">Go to sign in</a> ·{' '}
          <a href="/workspace">Browse workspaces</a>
        </p>
      }
    >
      {token && (
        <div className="auth-feedback-stack">
          {status === 'verifying' && (
            <p className="auth-inline-note" role="status">
              {verifyMessage}
            </p>
          )}
          {status === 'verified' && (
            <>
              <p className="form-feedback success" role="status">
                {verifyMessage}
              </p>
              <a className="button button-primary button-large registration-submit" href="/login">
                Continue to sign in
              </a>
            </>
          )}
          {status === 'error' && (
            <p className="form-feedback error" role="alert">
              {verifyMessage}
            </p>
          )}
        </div>
      )}

      {(!token || status === 'error') && (
        <form className="auth-form" onSubmit={handleResend}>
          <label className="form-field">
            <span>Account email</span>
            <input
              name="email"
              type="email"
              autoComplete="username"
              placeholder="name@company.com"
              value={resendEmail}
              onChange={(event) => setResendEmail(event.target.value)}
              required
            />
          </label>

          {resendFeedback && (
            <p
              className={`form-feedback ${resendFeedback.type}`}
              role={resendFeedback.type === 'error' ? 'alert' : 'status'}
            >
              {resendFeedback.message}
            </p>
          )}

          <button
            type="submit"
            className="button button-primary button-large registration-submit"
            disabled={isResending}
          >
            {isResending ? 'Sending verification email…' : 'Resend verification email'}
          </button>
        </form>
      )}
    </AuthSplitShell>
  );
}

export function EmailVerificationBanner({ user }: { user: AuthUser }) {
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);

  if (isDemoRepositoryEnabled() || user.isDemo || user.emailVerifiedAt) {
    return null;
  }

  async function handleResend() {
    setIsSending(true);
    setFeedback(null);
    try {
      const result = await resendVerificationEmail(user.email);
      setFeedback({ type: 'success', message: result.message });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to send verification email.',
      });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="workspace-verify-banner" role="status">
      <div className="workspace-verify-copy">
        <strong>Email verification pending</strong>
        <span>
          Confirm your account email ({user.email}) so password resets and notifications reach your inbox.
        </span>
        {feedback && (
          <p className={`workspace-verify-feedback ${feedback.type}`}>{feedback.message}</p>
        )}
      </div>
      <button
        type="button"
        className="button button-secondary button-sm"
        onClick={handleResend}
        disabled={isSending}
      >
        {isSending ? 'Sending…' : 'Resend verification email'}
      </button>
    </div>
  );
}

export function SessionLogoutActions({
  accessToken,
  isDemo = false,
  onSignedOut,
}: {
  accessToken: string;
  isDemo?: boolean;
  onSignedOut: () => void;
}) {
  const [busyMode, setBusyMode] = useState<'single' | 'all' | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSingleSignOut() {
    setBusyMode('single');
    setErrorMessage('');
    try {
      await signOut();
      onSignedOut();
      window.location.assign('/');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to sign out right now.');
      setBusyMode(null);
    }
  }

  async function handleAllSignOut() {
    setBusyMode('all');
    setErrorMessage('');
    try {
      await signOutAllSessions(accessToken);
      onSignedOut();
      window.location.assign('/login');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onSignedOut();
        window.location.assign('/login?sessionExpired=1');
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to sign out active sessions.',
      );
      setBusyMode(null);
    }
  }

  return (
    <div className="workspace-user-actions">
      <button
        type="button"
        className="text-button"
        onClick={handleSingleSignOut}
        disabled={busyMode !== null}
      >
        {busyMode === 'single' ? 'Signing out…' : 'Sign out'}
      </button>
      {!isDemo && (
        <button
          type="button"
          className="text-button text-button-muted"
          onClick={handleAllSignOut}
          disabled={busyMode !== null}
        >
          {busyMode === 'all' ? 'Revoking sessions…' : 'Sign out all sessions'}
        </button>
      )}
      {errorMessage && <p className="inline-error">{errorMessage}</p>}
    </div>
  );
}
