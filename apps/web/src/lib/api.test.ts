import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, signOutAllSessions } from './api';

vi.mock('./demo-store', () => ({
  demoRegister: vi.fn(),
  demoRequest: vi.fn(),
  demoRestoreSession: vi.fn(),
  demoSignIn: vi.fn(),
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
