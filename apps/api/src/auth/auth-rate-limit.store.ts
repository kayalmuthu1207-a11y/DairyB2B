import { Injectable } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuthRateLimitStore {
  constructor(private readonly prisma: PrismaService) {}

  async consume(key: string, windowMs: number, limit: number) {
    const hash = createHash('sha256').update(key).digest('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + windowMs);
    const rows = await this.prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
      INSERT INTO "AuthRateBucket" ("key", "count", "expiresAt") VALUES (${hash}, 1, ${expires})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "AuthRateBucket"."expiresAt" <= ${now} THEN 1 ELSE LEAST("AuthRateBucket"."count" + 1, ${limit + 1}) END,
        "expiresAt" = CASE WHEN "AuthRateBucket"."expiresAt" <= ${now} THEN ${expires} ELSE "AuthRateBucket"."expiresAt" END
      RETURNING "count", "expiresAt"
    `;
    if (randomInt(100) === 0) {
      await this.prisma.authRateBucket.deleteMany({ where: { expiresAt: { lt: now } } });
    }
    return rows[0];
  }
}
