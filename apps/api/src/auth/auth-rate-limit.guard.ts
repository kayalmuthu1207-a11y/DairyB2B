import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isIP } from 'node:net';
import { AuthRateLimitStore } from './auth-rate-limit.store.js';

export const AUTH_RATE_LIMIT_KEY = 'authRateLimit';
export interface AuthRateLimitOptions {
  action: string;
  limit: number;
  windowMs: number;
  includeEmail?: boolean;
}
export const AuthRateLimit = (options: AuthRateLimitOptions) => SetMetadata(AUTH_RATE_LIMIT_KEY, options);

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly store: AuthRateLimitStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const config = this.reflector.getAllAndOverride<AuthRateLimitOptions>(AUTH_RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]);
    if (!config) return true;
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    // Vercel supplies this header at its edge. Ignore it on other hosts.
    const vercelIp = process.env.VERCEL === '1' ? req?.headers?.['x-vercel-forwarded-for'] : undefined;
    const ip = typeof vercelIp === 'string' && isIP(vercelIp)
      ? vercelIp : String(req?.ip ?? req?.socket?.remoteAddress ?? 'unknown');
    const email = config.includeEmail && typeof req?.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const keys = email
      ? [[`${config.action}:ip:${ip}`, config.limit * 5], [`${config.action}:ip:${ip}:email:${email}`, config.limit]] as const
      : [[`${config.action}:ip:${ip}`, config.limit]] as const;
    for (const [key, limit] of keys) {
      const bucket = await this.store.consume(key, config.windowMs, limit);
      if (bucket.count > limit) {
        const retryAfterSec = Math.max(1, Math.ceil((bucket.expiresAt.getTime() - Date.now()) / 1000));
        res?.setHeader?.('Retry-After', String(retryAfterSec));
        throw new HttpException({
          statusCode: HttpStatus.TOO_MANY_REQUESTS, code: 'too_many_requests',
          message: `Too many ${config.action} attempts. Please retry in ${retryAfterSec} seconds.`,
        }, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    return true;
  }
}
