import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  fetchDemoStatus,
  requestApi,
  requestMultipartApi,
  restoreSession,
  signIn,
  signInAsDemo,
  signOut,
  signOutAllSessions,
} from './api';

const demoEnabledMock = vi.hoisted(() => vi.fn(() => false));
const demoSignInByRoleMock = vi.hoisted(() => vi.fn());

vi.mock('./demo-store', () => ({
  demoRegister: vi.fn(),
  demoRequest: vi.fn(),
  demoRestoreSession: vi.fn(),
  demoSignIn: vi.fn(),
  demoSignInByRole: demoSignInByRoleMock,
  demoSignOut: vi.fn(),
  isDemoRepositoryEnabled: demoEnabledMock,
}));

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('signOutAllSessions expired token handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refreshes an expired access token and retries POST /auth/logout-all once', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(401, { statusCode: 401, code: 'invalid_token', message: 'invalid_token' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          accessToken: 'fresh-access-token',
          data: {
            id: 'user-1',
            email: 'owner@example.test',
            fullName: 'Dairy Owner',
            phone: null,
            role: 'manufacturer_owner',
            businessId: null,
            mustChangePassword: false,
            emailVerifiedAt: null,
            status: 'active',
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { success: true }));

    const result = await signOutAllSessions('expired-access-token');

    expect(result).toEqual({ success: true });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/auth/logout-all');
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('/api/auth/refresh');
    expect(fetchSpy.mock.calls[2]?.[0]).toBe('/api/auth/logout-all');

    const retryHeaders = fetchSpy.mock.calls[2]?.[1]?.headers as Headers;
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-access-token');
  });

  it('throws 401 ApiError when refresh also fails so the UI can trigger re-authentication', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(401, { statusCode: 401, code: 'invalid_token', message: 'invalid_token' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(401, {
          statusCode: 401,
          code: 'invalid_refresh_token',
          message: 'invalid_refresh_token',
        }),
      );

    await expect(signOutAllSessions('expired-access-token')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    } satisfies Partial<ApiError>);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('production demo login API client', () => {
  afterEach(() => {
    demoEnabledMock.mockReturnValue(false);
    vi.restoreAllMocks();
    demoSignInByRoleMock.mockReset();
  });

  it('returns disabled demo status safely when not provisioned or unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(200, { enabled: false, roles: [] }),
    );
    await expect(fetchDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));
    await expect(fetchDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });
  });

  it('never routes Sample Login into legacy browser demo-store even when VITE_DEMO_MODE is active', async () => {
    demoEnabledMock.mockReturnValue(true);
    await expect(fetchDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });
    expect(demoSignInByRoleMock).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(200, {
        accessToken: 'demo-jwt-token',
        data: {
          id: 'demo-mfg-1',
          email: 'demo.manufacturer@dairylink.demo',
          fullName: 'Aarav Demo',
          phone: null,
          role: 'manufacturer_owner',
          businessId: 'demo-biz-mfg',
          mustChangePassword: false,
          emailVerifiedAt: null,
          isDemo: true,
          status: 'active',
        },
      }),
    );

    const session = await signInAsDemo('manufacturer');
    expect(session.user.isDemo).toBe(true);
    expect(demoSignInByRoleMock).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/demo-login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ role: 'manufacturer' }),
      }),
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await signOut();
  });

  it('enforces client-side read-only mode across demo sign-in, session refresh, and clears on normal sign-in', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(200, {
        accessToken: 'demo-jwt-token',
        data: {
          id: 'demo-mfg-1',
          email: 'demo.manufacturer@dairylink.demo',
          fullName: 'Aarav Demo',
          phone: null,
          role: 'manufacturer_owner',
          businessId: 'demo-biz-mfg',
          mustChangePassword: false,
          emailVerifiedAt: null,
          isDemo: true,
          status: 'active',
        },
      }),
    );

    const session = await signInAsDemo('manufacturer');
    expect(session.user.isDemo).toBe(true);
    expect(session.user.role).toBe('manufacturer_owner');

    fetchSpy.mockResolvedValueOnce(jsonResponse(200, []));
    await expect(requestApi('/products', session.accessToken)).resolves.toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    await expect(
      requestApi('/products', session.accessToken, {
        method: 'POST',
        body: JSON.stringify({ name: 'Blocked Demo Product' }),
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'demo_read_only',
    } satisfies Partial<ApiError>);

    const formData = new FormData();
    await expect(
      requestMultipartApi('/compliance/rec-1/document', session.accessToken, formData, 'POST'),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'demo_read_only',
    } satisfies Partial<ApiError>);

    // No extra network requests triggered for blocked demo writes
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Refresh preserves isDemo read-only restriction
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(200, {
        accessToken: 'demo-jwt-refreshed',
        data: {
          id: 'demo-mfg-1',
          email: 'demo.manufacturer@dairylink.demo',
          fullName: 'Aarav Demo',
          phone: null,
          role: 'manufacturer_owner',
          businessId: 'demo-biz-mfg',
          mustChangePassword: false,
          emailVerifiedAt: null,
          isDemo: true,
          status: 'active',
        },
      }),
    );
    const restored = await restoreSession();
    expect(restored.user.isDemo).toBe(true);
    await expect(
      requestApi('/products', restored.accessToken, { method: 'PATCH', body: JSON.stringify({}) }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'demo_read_only',
    } satisfies Partial<ApiError>);

    // Signing out and signing into a normal account restores normal writes
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await signOut();

    fetchSpy.mockResolvedValueOnce(
      jsonResponse(200, {
        accessToken: 'normal-jwt',
        data: {
          id: 'real-mfg-1',
          email: 'owner@real.test',
          fullName: 'Real Owner',
          phone: null,
          role: 'manufacturer_owner',
          businessId: 'real-biz-mfg',
          mustChangePassword: false,
          emailVerifiedAt: null,
          isDemo: false,
          status: 'active',
        },
      }),
    );
    const realSession = await signIn('owner@real.test', 'ValidPass123!');
    expect(realSession.user.isDemo).toBe(false);

    fetchSpy.mockResolvedValueOnce(jsonResponse(201, { id: 'prod-1' }));
    await expect(
      requestApi('/products', realSession.accessToken, {
        method: 'POST',
        body: JSON.stringify({ name: 'Real Product' }),
      }),
    ).resolves.toEqual({ id: 'prod-1' });
  });
});
