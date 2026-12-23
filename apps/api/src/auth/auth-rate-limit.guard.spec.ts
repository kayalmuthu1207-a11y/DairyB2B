import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthRateLimitGuard, type AuthRateLimitOptions } from './auth-rate-limit.guard';

class TestableAuthRateLimitGuard extends AuthRateLimitGuard {
  protected override readonly maxBuckets = 3;
}

function createContext(ip: string, email?: string) {
  const setHeader = vi.fn();
  const handler = () => undefined;
  class DummyController {}
  const ctx = {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => ({
        ip,
        body: email ? { email } : {},
      }),
      getResponse: () => ({ setHeader }),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
  return { ctx, setHeader };
}

describe('AuthRateLimitGuard (isolated)', () => {
  it('enforces configured rate limits and emits Retry-After on 429', () => {
    const options: AuthRateLimitOptions = { action: 'login', limit: 2, windowMs: 60_000, includeEmail: true };
    const reflector = {
      getAllAndOverride: vi.fn(() => options),
    } as unknown as Reflector;
    const guard = new AuthRateLimitGuard(reflector);

    expect(guard.canActivate(createContext('10.0.0.1', 'user@example.test').ctx)).toBe(true);
    expect(guard.canActivate(createContext('10.0.0.1', 'user@example.test').ctx)).toBe(true);

    const blocked = createContext('10.0.0.1', 'user@example.test');
    let caught: unknown;
    try {
      guard.canActivate(blocked.ctx);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(blocked.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
  });

  it('uses bounded LRU eviction instead of clearing all active rate-limit buckets', () => {
    const options: AuthRateLimitOptions = { action: 'login', limit: 2, windowMs: 60_000 };
    const reflector = {
      getAllAndOverride: vi.fn(() => options),
    } as unknown as Reflector;
    const guard = new TestableAuthRateLimitGuard(reflector);

    // Fill all 3 bucket slots: A (10.0.0.1), B (10.0.0.2), C (10.0.0.3)
    expect(guard.canActivate(createContext('10.0.0.1').ctx)).toBe(true);
    expect(guard.canActivate(createContext('10.0.0.2').ctx)).toBe(true);
    expect(guard.canActivate(createContext('10.0.0.3').ctx)).toBe(true);

    // Touch A again (reaches limit=2 and moves A to MRU tail; B is now oldest/LRU)
    expect(guard.canActivate(createContext('10.0.0.1').ctx)).toBe(true);

    // Insert D (10.0.0.4) -> must evict B only, preserving A and C
    expect(guard.canActivate(createContext('10.0.0.4').ctx)).toBe(true);

    // A must still be blocked on its 3rd attempt (proving buckets were NOT wiped)
    expect(() => guard.canActivate(createContext('10.0.0.1').ctx)).toThrow(HttpException);

    // C also had 1 attempt preserved (2nd attempt succeeds, 3rd attempt blocks)
    expect(guard.canActivate(createContext('10.0.0.3').ctx)).toBe(true);
    expect(() => guard.canActivate(createContext('10.0.0.3').ctx)).toThrow(HttpException);
  });
});
