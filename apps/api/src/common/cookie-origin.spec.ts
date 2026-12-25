import type { Request, Response, NextFunction } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { enforceCookieOrigin } from './cookie-origin.js';

describe('cookie origin protection', () => {
  it('rejects unsafe cookie requests from missing or untrusted origins', () => {
    const middleware = enforceCookieOrigin('https://app.example');
    const json = vi.fn();
    const res = { status: vi.fn(() => ({ json })) } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    middleware({ method: 'POST', headers: { cookie: 'dairylink_refresh=token' } } as Request, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
    middleware({ method: 'POST', headers: { cookie: 'dairylink_refresh=token', origin: 'https://app.example' } } as Request, res, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
