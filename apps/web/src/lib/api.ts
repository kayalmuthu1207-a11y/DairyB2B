import {
  demoRegister,
  demoRequest,
  demoRestoreSession,
  demoSignIn,
  demoSignOut,
  isDemoRepositoryEnabled,
} from './demo-store';

export type AppRole =
  | 'platform_admin'
  | 'manufacturer_owner'
  | 'manufacturer_staff'
  | 'retailer_owner'
  | 'retailer_staff';

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AppRole;
  businessId: string | null;
  mustChangePassword: boolean;
  emailVerifiedAt?: string | null;
  isDemo?: boolean;
  status: 'active' | 'disabled';
};

export type DemoRoleOption = {
  role: 'manufacturer' | 'retailer';
  label: string;
  description: string;
};

export type DemoStatusResponse = {
  enabled: boolean;
  roles: DemoRoleOption[];
};

export type AuthSession = {
  user: AuthUser;
  accessToken: string;
};

export type RegistrationInput = {
  fullName: string;
  email: string;
  password: string;
  role: 'manufacturer_owner' | 'retailer_owner';
  phone?: string;
};

type RegisteredAccount = {
  email: string;
  fullName: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let activeAccessToken: string | null = null;
let activeSessionIsDemo = false;
const retiredAccessTokens = new Set<string>();
let pendingRefreshPromise: Promise<AuthSession> | null = null;
let refreshTerminalFailure = false;

function setActiveSession(session: AuthSession): void {
  activeAccessToken = session.accessToken;
  activeSessionIsDemo = session.user.isDemo === true;
}

function clearActiveSession(): void {
  activeAccessToken = null;
  activeSessionIsDemo = false;
  retiredAccessTokens.clear();
  refreshTerminalFailure = false;
}

function assertWriteAllowedForDemo(method?: string): void {
  if (!activeSessionIsDemo) {
    return;
  }
  const normalized = String(method ?? 'GET').toUpperCase();
  if (normalized !== 'GET' && normalized !== 'HEAD') {
    throw new ApiError(CODE_MESSAGES.demo_read_only, 403, 'demo_read_only');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const CODE_MESSAGES: Record<string, string> = {
  email_in_use: 'An account with this email already exists.',
  invalid_credentials: 'Invalid email or password.',
  missing_token: 'Sign in required. Please log in to continue.',
  invalid_token: 'Your session expired. Please sign in again.',
  missing_refresh_token: 'No active session cookie found. Please sign in.',
  invalid_refresh_token: 'Your session is no longer valid. Please sign in again.',
  refresh_token_reused: 'Session security check triggered. Please sign in again.',
  password_change_required: 'You must change your temporary password before continuing.',
  owner_only: 'Only a business owner can perform this action.',
  admin_only: 'Platform administrator access is required.',
  business_required: 'Complete your business profile first.',
  business_not_approved: 'Your business must be approved by an administrator first.',
  retailer_not_approved: 'The selected retailer business is not approved yet.',
  business_already_exists: 'A business profile already exists for this account.',
  too_many_requests: 'Too many requests. Please wait a moment and try again.',
  invalid_or_expired_token: 'This link is invalid or has expired. Please request a new one.',
  demo_read_only: 'Demo preview accounts are read-only and cannot modify records, files, staff, or passwords.',
  demo_login_unavailable: 'Demo preview accounts are not currently provisioned on this server.',
  demo_account_restricted: 'This action is restricted for demo preview accounts.',
};

function getErrorDetails(payload: unknown, status: number): { message: string; code?: string } {
  if (isRecord(payload)) {
    const rawCode =
      typeof payload.code === 'string'
        ? payload.code
        : isRecord(payload.error) && typeof payload.error.code === 'string'
          ? payload.error.code
          : undefined;

    if (typeof payload.message === 'string') {
      const mapped = CODE_MESSAGES[payload.message] ?? (rawCode ? CODE_MESSAGES[rawCode] : undefined);
      return {
        message: mapped && payload.message === rawCode ? mapped : payload.message,
        code: rawCode,
      };
    }

    if (Array.isArray(payload.message)) {
      const messages = payload.message.filter((message): message is string => typeof message === 'string');
      if (messages.length > 0) {
        return { message: messages.join(' '), code: rawCode };
      }
    }

    if (isRecord(payload.error) && typeof payload.error.message === 'string') {
      return { message: payload.error.message, code: rawCode };
    }

    if (rawCode && CODE_MESSAGES[rawCode]) {
      return { message: CODE_MESSAGES[rawCode], code: rawCode };
    }
  }

  return { message: `Request failed with status ${status}.` };
}

async function runWithRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
    return navigator.locks.request('dairylink_live_auth_refresh', { mode: 'exclusive' }, () => work());
  }
  return work();
}

async function refreshLiveSession(): Promise<AuthSession> {
  if (!pendingRefreshPromise) {
    pendingRefreshPromise = runWithRefreshLock(async () => {
      const previousToken = activeAccessToken;
      try {
        const payload = await requestJsonRaw('/auth/refresh', { method: 'POST' }, undefined, false);
        const session = parseAuthSession(payload);
        if (previousToken && previousToken !== session.accessToken) {
          retiredAccessTokens.add(previousToken);
        }
        retiredAccessTokens.delete(session.accessToken);
        setActiveSession(session);
        refreshTerminalFailure = false;
        return session;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          refreshTerminalFailure = true;
          activeAccessToken = null;
          activeSessionIsDemo = false;
        }
        throw error;
      }
    }).finally(() => {
      pendingRefreshPromise = null;
    });
  }
  return pendingRefreshPromise;
}

function resolveAccessToken(explicitToken?: string): string | undefined {
  if (explicitToken && !retiredAccessTokens.has(explicitToken)) {
    return explicitToken;
  }
  return activeAccessToken ?? undefined;
}

async function executeFetch(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
  isMultipart = false,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!isMultipart && init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const tokenToUse = resolveAccessToken(accessToken);
  if (tokenToUse) {
    headers.set('Authorization', `Bearer ${tokenToUse}`);
  }

  return fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
}

async function requestJsonRaw<T = unknown>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
  allowRefresh = true,
  isMultipart = false,
): Promise<T> {
  let response = await executeFetch(path, init, accessToken, isMultipart);

  if (
    response.status === 401 &&
    allowRefresh &&
    !refreshTerminalFailure &&
    !path.startsWith('/auth/') &&
    (accessToken || activeAccessToken)
  ) {
    try {
      const tokenSent = resolveAccessToken(accessToken);
      if (tokenSent) {
        retiredAccessTokens.add(tokenSent);
      }
      const refreshed = await refreshLiveSession();
      response = await executeFetch(path, init, refreshed.accessToken, isMultipart);
    } catch {
      activeAccessToken = null;
    }
  }

  let payload: unknown;
  try {
    const responseText = await response.text();
    payload = responseText ? JSON.parse(responseText) : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      if (!response.ok) {
        throw new ApiError(`Request failed with status ${response.status}.`, response.status);
      }
      throw new Error('The server returned an unreadable response.');
    }
    throw error;
  }

  if (!response.ok) {
    const { message, code } = getErrorDetails(payload, response.status);
    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}

function parseAuthSession(payload: unknown): AuthSession {
  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    typeof payload.data.id !== 'string' ||
    typeof payload.data.email !== 'string' ||
    typeof payload.data.fullName !== 'string' ||
    typeof payload.data.role !== 'string' ||
    typeof payload.data.status !== 'string' ||
    typeof payload.accessToken !== 'string'
  ) {
    throw new Error('The authentication response was incomplete.');
  }

  const role = payload.data.role;
  if (
    role !== 'platform_admin' &&
    role !== 'manufacturer_owner' &&
    role !== 'manufacturer_staff' &&
    role !== 'retailer_owner' &&
    role !== 'retailer_staff'
  ) {
    throw new Error('The account has an unsupported role.');
  }

  if (payload.data.status !== 'active' && payload.data.status !== 'disabled') {
    throw new Error('The account has an unsupported status.');
  }

  const phone = payload.data.phone;
  const businessId = payload.data.businessId;
  const mustChangePassword = payload.data.mustChangePassword;
  const rawEmailVerifiedAt = payload.data.emailVerifiedAt;
  const emailVerifiedAt =
    typeof rawEmailVerifiedAt === 'string'
      ? rawEmailVerifiedAt
      : rawEmailVerifiedAt === null || rawEmailVerifiedAt === undefined
        ? null
        : null;

  if (
    (phone !== null && typeof phone !== 'string') ||
    (businessId !== null && typeof businessId !== 'string') ||
    typeof mustChangePassword !== 'boolean'
  ) {
    throw new Error('The authentication response was incomplete.');
  }

  return {
    accessToken: payload.accessToken,
    user: {
      id: payload.data.id,
      email: payload.data.email,
      fullName: payload.data.fullName,
      role,
      status: payload.data.status,
      phone,
      businessId,
      mustChangePassword,
      emailVerifiedAt,
      isDemo: payload.data.isDemo === true,
    },
  };
}

export type HealthResponse = {
  status: string;
  service: string;
  database: string;
  timestamp: string;
};

export async function fetchHealth(): Promise<HealthResponse> {
  if (isDemoRepositoryEnabled()) {
    return demoRequest<HealthResponse>('/health');
  }
  return requestJsonRaw<HealthResponse>('/health', {}, undefined, false);
}

export async function registerAccount(input: RegistrationInput): Promise<RegisteredAccount> {
  if (isDemoRepositoryEnabled()) {
    return demoRegister(input.fullName, input.email, input.password, input.role);
  }
  const payload = await requestJsonRaw('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  }, undefined, false);

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    typeof payload.data.email !== 'string' ||
    typeof payload.data.fullName !== 'string' ||
    typeof payload.accessToken !== 'string'
  ) {
    throw new Error('The server did not confirm account creation.');
  }

  retiredAccessTokens.clear();
  refreshTerminalFailure = false;
  activeAccessToken = payload.accessToken;
  return { email: payload.data.email, fullName: payload.data.fullName };
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (isDemoRepositoryEnabled()) {
    return demoSignIn(email, password);
  }
  const payload = await requestJsonRaw('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }, undefined, false);
  const session = parseAuthSession(payload);
  retiredAccessTokens.clear();
  refreshTerminalFailure = false;
  setActiveSession(session);
  return session;
}

export async function fetchDemoStatus(): Promise<DemoStatusResponse> {
  if (isDemoRepositoryEnabled()) {
    return { enabled: false, roles: [] };
  }
  try {
    const payload = await requestJsonRaw<unknown>('/auth/demo-status', {}, undefined, false);
    if (!isRecord(payload) || payload.enabled !== true || !Array.isArray(payload.roles)) {
      return { enabled: false, roles: [] };
    }
    const roles = payload.roles.filter(
      (item): item is DemoRoleOption =>
        isRecord(item) &&
        (item.role === 'manufacturer' || item.role === 'retailer') &&
        typeof item.label === 'string' &&
        typeof item.description === 'string',
    );
    return { enabled: roles.length > 0, roles };
  } catch {
    return { enabled: false, roles: [] };
  }
}

export async function signInAsDemo(role: 'manufacturer' | 'retailer'): Promise<AuthSession> {
  const payload = await requestJsonRaw(
    '/auth/demo-login',
    {
      method: 'POST',
      body: JSON.stringify({ role }),
    },
    undefined,
    false,
  );
  const session = parseAuthSession(payload);
  retiredAccessTokens.clear();
  refreshTerminalFailure = false;
  setActiveSession(session);
  return session;
}

export async function restoreSession(): Promise<AuthSession> {
  if (isDemoRepositoryEnabled()) {
    return demoRestoreSession();
  }
  refreshTerminalFailure = false;
  return refreshLiveSession();
}

export async function signOut(): Promise<void> {
  clearActiveSession();
  if (isDemoRepositoryEnabled()) {
    demoSignOut();
    return;
  }
  await requestJsonRaw('/auth/logout', { method: 'POST' }, undefined, false);
}

export async function signOutAllSessions(accessToken: string): Promise<{ success: boolean }> {
  if (isDemoRepositoryEnabled()) {
    clearActiveSession();
    demoSignOut();
    return { success: true };
  }
  if (accessToken && !activeAccessToken) {
    activeAccessToken = accessToken;
  }
  try {
    return await requestJsonRaw<{ success: boolean }>(
      '/auth/logout-all',
      { method: 'POST' },
      accessToken,
      false,
      false,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !refreshTerminalFailure) {
      const tokenSent = resolveAccessToken(accessToken);
      if (tokenSent) {
        retiredAccessTokens.add(tokenSent);
      }
      const refreshed = await refreshLiveSession();
      return await requestJsonRaw<{ success: boolean }>(
        '/auth/logout-all',
        { method: 'POST' },
        refreshed.accessToken,
        false,
        false,
      );
    }
    throw error;
  } finally {
    clearActiveSession();
  }
}

export async function requestPasswordReset(
  email: string,
): Promise<{ success: boolean; message: string }> {
  if (isDemoRepositoryEnabled()) {
    return {
      success: true,
      message: 'Password reset emails are unavailable in demo mode. Switch to live mode to send reset links.',
    };
  }
  return requestJsonRaw<{ success: boolean; message: string }>(
    '/auth/forgot-password',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
    undefined,
    false,
  );
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<{ success: boolean }> {
  if (isDemoRepositoryEnabled()) {
    throw new ApiError('Password reset links require the live backend API.', 400);
  }
  const result = await requestJsonRaw<{ success: boolean }>(
    '/auth/reset-password',
    {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    },
    undefined,
    false,
  );
  activeAccessToken = null;
  retiredAccessTokens.clear();
  refreshTerminalFailure = false;
  return result;
}

export async function verifyEmailToken(
  token: string,
): Promise<{ success: boolean; emailVerifiedAt: string }> {
  if (isDemoRepositoryEnabled()) {
    throw new ApiError('Email verification links require the live backend API.', 400);
  }
  return requestJsonRaw<{ success: boolean; emailVerifiedAt: string }>(
    '/auth/verify-email',
    {
      method: 'POST',
      body: JSON.stringify({ token }),
    },
    undefined,
    false,
  );
}

export async function resendVerificationEmail(
  email: string,
): Promise<{ success: boolean; message: string }> {
  if (isDemoRepositoryEnabled()) {
    return {
      success: true,
      message: 'Verification emails are unavailable in demo mode. Switch to live mode to send verification links.',
    };
  }
  return requestJsonRaw<{ success: boolean; message: string }>(
    '/auth/resend-verification',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
    undefined,
    false,
  );
}

export async function requestApi<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  assertWriteAllowedForDemo(init.method);
  if (isDemoRepositoryEnabled()) {
    return Promise.resolve(demoRequest<T>(path, init, accessToken));
  }
  if (accessToken && !activeAccessToken) {
    activeAccessToken = accessToken;
  }
  return requestJsonRaw<T>(path, init, accessToken, true, false);
}

export async function requestMultipartApi<T>(
  path: string,
  accessToken: string,
  formData: FormData,
  method: 'POST' | 'PATCH' = 'POST',
): Promise<T> {
  assertWriteAllowedForDemo(method);
  if (isDemoRepositoryEnabled()) {
    throw new ApiError('File uploads are only supported when connected to the live backend API.', 400);
  }
  if (accessToken && !activeAccessToken) {
    activeAccessToken = accessToken;
  }
  return requestJsonRaw<T>(path, { method, body: formData }, accessToken, true, true);
}

export async function downloadProtectedFile(
  path: string,
  accessToken: string,
  fallbackFileName: string,
): Promise<void> {
  if (isDemoRepositoryEnabled()) {
    throw new ApiError('Protected file downloads require the live backend API.', 400);
  }
  if (accessToken && !activeAccessToken) {
    activeAccessToken = accessToken;
  }

  let response = await executeFetch(path, { method: 'GET' }, accessToken, false);
  if (response.status === 401 && !refreshTerminalFailure && (accessToken || activeAccessToken)) {
    try {
      const tokenSent = resolveAccessToken(accessToken);
      if (tokenSent) {
        retiredAccessTokens.add(tokenSent);
      }
      const refreshed = await refreshLiveSession();
      response = await executeFetch(path, { method: 'GET' }, refreshed.accessToken, false);
    } catch (error) {
      activeAccessToken = null;
      throw error;
    }
  }

  if (!response.ok) {
    let payload: unknown;
    try {
      const txt = await response.text();
      payload = txt ? JSON.parse(txt) : undefined;
    } catch {
      payload = undefined;
    }
    const { message, code } = getErrorDetails(payload, response.status);
    throw new ApiError(message, response.status, code);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dl-order-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export { isDemoRepositoryEnabled };
