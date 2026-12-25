import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchDemoStatus, signInAsDemo, signOutAllSessions } from './api';

vi.mock('./demo-store', () => ({
  demoRegister: vi.fn(),
  demoRequest: vi.fn(),
  demoRestoreSession: vi.fn(),
  demoSignIn: vi.fn(),
  demoSignInByRole: vi.fn(),
  demoSignOut: vi.fn(),
  isDemoRepositoryEnabled: () => false,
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
    vi.restoreAllMocks();
  });

  it('returns disabled demo status safely when not provisioned or unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(200, { enabled: false, roles: [] }),
    );
    await expect(fetchDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));
    await expect(fetchDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });
  });

  it('submits only role name to POST /auth/demo-login without embedding credentials', async () => {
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
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/demo-login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ role: 'manufacturer' }),
      }),
    );
  });
});
