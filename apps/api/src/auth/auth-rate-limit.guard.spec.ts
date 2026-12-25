import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { AuthRateLimitStore } from './auth-rate-limit.store.js';

function context(ip: string, email?: string) {
  const setHeader = vi.fn();
  return { setHeader, ctx: {
    getHandler: () => undefined, getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ ip, body: { email } }), getResponse: () => ({ setHeader }) }),
  } as unknown as ExecutionContext };
}

describe('AuthRateLimitGuard', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('uses the Vercel client IP only on Vercel', async () => {
    const consume = vi.fn(async () => ({ count: 1, expiresAt: new Date(Date.now() + 1000) }));
    const store = { consume } as unknown as AuthRateLimitStore;
    const reflector = { getAllAndOverride: () => ({ action: 'login', limit: 2, windowMs: 1000 }) } as unknown as Reflector;
    const ctx = { getHandler: () => undefined, getClass: () => undefined, switchToHttp: () => ({
      getRequest: () => ({ ip: '127.0.0.1', headers: { 'x-vercel-forwarded-for': '203.0.113.1' } }),
      getResponse: () => ({}),
    }) } as unknown as ExecutionContext;
    vi.stubEnv('VERCEL', '1');
    await new AuthRateLimitGuard(reflector, store).canActivate(ctx);
    expect(consume).toHaveBeenLastCalledWith('login:ip:203.0.113.1', 1000, 2);
    vi.stubEnv('VERCEL', '0');
    await new AuthRateLimitGuard(reflector, store).canActivate(ctx);
    expect(consume).toHaveBeenLastCalledWith('login:ip:127.0.0.1', 1000, 2);
  });
  it('uses shared counters and rejects requests over the configured limit', async () => {
    const counts = new Map<string, number>();
    const store = { consume: vi.fn(async (key: string) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count, expiresAt: new Date(Date.now() + 60_000) };
    }) } as unknown as AuthRateLimitStore;
    const reflector = { getAllAndOverride: () => ({ action: 'login', limit: 2, windowMs: 60_000, includeEmail: true }) } as unknown as Reflector;
    const first = new AuthRateLimitGuard(reflector, store);
    const second = new AuthRateLimitGuard(reflector, store);
    await expect(first.canActivate(context('ip', 'a@test').ctx)).resolves.toBe(true);
    await expect(second.canActivate(context('ip', 'a@test').ctx)).resolves.toBe(true);
    const blocked = context('ip', 'a@test');
    await expect(first.canActivate(blocked.ctx)).rejects.toBeInstanceOf(HttpException);
    expect(blocked.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    await expect(second.canActivate(context('other-ip', 'a@test').ctx)).resolves.toBe(true);
  });

  it('returns 429 for an exhausted bucket', async () => {
    const store = { consume: async () => ({ count: 3, expiresAt: new Date(Date.now() + 1000) }) } as unknown as AuthRateLimitStore;
    const reflector = { getAllAndOverride: () => ({ action: 'reset', limit: 2, windowMs: 1000 }) } as unknown as Reflector;
    const guard = new AuthRateLimitGuard(reflector, store);
    await expect(guard.canActivate(context('ip').ctx)).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
  });
});
