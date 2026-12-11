import { demoRegister, demoRequest, demoRestoreSession, demoSignIn, demoSignOut, isDemoRepositoryEnabled } from './demo-store';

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
  status: 'active' | 'disabled';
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
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getErrorMessage(payload: unknown, status: number): string {
  if (isRecord(payload) && typeof payload.message === 'string') {
    if (payload.message === 'email_in_use') {
      return 'An account with this email already exists.';
    }

    return payload.message;
  }

  if (isRecord(payload) && Array.isArray(payload.message)) {
    const messages = payload.message.filter((message): message is string => typeof message === 'string');
    if (messages.length > 0) {
      return messages.join(' ');
    }
  }

  return `Request failed with status ${status}.`;
}

async function requestJson<T = unknown>(path: string, init: RequestInit = {}, accessToken?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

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
    throw new ApiError(getErrorMessage(payload, response.status), response.status);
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
  return requestJson<HealthResponse>('/health');
}

export async function registerAccount(input: RegistrationInput): Promise<RegisteredAccount> {
  if (isDemoRepositoryEnabled()) {
    return demoRegister(input.fullName, input.email, input.password, input.role);
  }
  const payload = await requestJson('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    typeof payload.data.email !== 'string' ||
    typeof payload.data.fullName !== 'string' ||
    typeof payload.accessToken !== 'string'
  ) {
    throw new Error('The server did not confirm account creation.');
  }

  return { email: payload.data.email, fullName: payload.data.fullName };
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (isDemoRepositoryEnabled()) {
    return demoSignIn(email, password);
  }
  const payload = await requestJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return parseAuthSession(payload);
}

export async function restoreSession(): Promise<AuthSession> {
  if (isDemoRepositoryEnabled()) {
    return demoRestoreSession();
  }
  const payload = await requestJson('/auth/refresh', { method: 'POST' });
  return parseAuthSession(payload);
}

export async function signOut(): Promise<void> {
  if (isDemoRepositoryEnabled()) {
    demoSignOut();
    return;
  }
  await requestJson('/auth/logout', { method: 'POST' });
}

export async function requestApi<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  if (isDemoRepositoryEnabled()) {
    return Promise.resolve(demoRequest<T>(path, init, accessToken));
  }
  return requestJson<T>(path, init, accessToken);
}

export { isDemoRepositoryEnabled };
