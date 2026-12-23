import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const AUTH_RATE_LIMIT_KEY = 'authRateLimit';

export interface AuthRateLimitOptions {
  action: string;
  limit: number;
  windowMs: number;
  includeEmail?: boolean;
}

/** Configures per-endpoint in-memory rate limiting for authentication routes. */
export const AuthRateLimit = (options: AuthRateLimitOptions) =>
  SetMetadata(AUTH_RATE_LIMIT_KEY, options);

interface RateBucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  protected readonly maxBuckets: number = MAX_BUCKETS;
  private readonly buckets = new Map<string, RateBucket>();

  constructor(private readonly reflector: Reflector) {}

  private pruneExpired(now: number) {
    if (this.buckets.size < this.maxBuckets) {
      return;
    }
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
    for (const oldestKey of this.buckets.keys()) {
      if (this.buckets.size < this.maxBuckets) {
        break;
      }
      this.buckets.delete(oldestKey);
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const config = this.reflector.getAllAndOverride<AuthRateLimitOptions>(
      AUTH_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!config) {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const ip = String(req?.ip ?? req?.socket?.remoteAddress ?? 'unknown');
    const rawEmail =
      config.includeEmail && typeof req?.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const bucketKey = rawEmail ? `${config.action}:${ip}:${rawEmail}` : `${config.action}:${ip}`;

    const now = Date.now();
    const existing = this.buckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      if (existing) {
        this.buckets.delete(bucketKey);
      }
      this.pruneExpired(now);
      this.buckets.set(bucketKey, { count: 1, resetAt: now + config.windowMs });
      return true;
    }

    // Refresh insertion order so active buckets stay at the tail (LRU eviction).
    this.buckets.delete(bucketKey);
    this.buckets.set(bucketKey, existing);

    if (existing.count >= config.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      if (res && typeof res.setHeader === 'function') {
        res.setHeader('Retry-After', String(retryAfterSec));
      }
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: 'too_many_requests',
          message: `Too many ${config.action} attempts. Please retry in ${retryAfterSec} seconds.`,
          error: {
            code: 'too_many_requests',
            message: `Too many ${config.action} attempts. Please retry in ${retryAfterSec} seconds.`,
            details: [{ retryAfterSeconds: retryAfterSec }],
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    existing.count += 1;
    return true;
  }
}
