import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMockRes, makeRefreshCookieReq } from './fixtures.helper.js';
import {
  assertIsolatedQaDatabase,
  cleanupQaRecords,
  createCleanupTracker,
  createQaPrismaService,
  createQaServices,
  getApplicationRowCounts,
} from './test-db.helper.js';

describe('Integration: Auth refresh-token concurrency and reuse detection (dairylink_test)', () => {
  const prisma = createQaPrismaService();
  const { authService } = createQaServices(prisma);
  const tracker = createCleanupTracker();

  beforeAll(async () => {
    await prisma.$connect();
    await assertIsolatedQaDatabase(prisma);
    expect(await getApplicationRowCounts(prisma)).toEqual({});
  });

  beforeEach(async () => {
    await assertIsolatedQaDatabase(prisma);
  });

  afterEach(async () => {
    await cleanupQaRecords(prisma, tracker);
    tracker.userIds.length = 0;
    tracker.businessIds.length = 0;
    tracker.addressIds.length = 0;
    tracker.categoryIds.length = 0;
    expect(await getApplicationRowCounts(prisma)).toEqual({});
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('allows only one concurrent refresh to succeed, detects reuse, and revokes all user refresh tokens', async () => {
    const tag = randomUUID().slice(0, 8);
    const password = `QaAuth!${tag}#2026`;
    const user = await prisma.user.create({
      data: {
        email: `auth-concurrent-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(password),
        fullName: `QA Auth User ${tag}`,
        role: 'retailer_owner',
        mustChangePassword: false,
        status: 'active',
      },
    });
    tracker.userIds.push(user.id);

    const loginRes = createMockRes();
    const loginSession = await authService.login({ email: user.email, password }, loginRes);
    expect(loginSession.accessToken).toBeTruthy();

    const initialRefreshToken = loginRes.cookies.dairylink_refresh;
    expect(initialRefreshToken).toBeTruthy();

    const resA = createMockRes();
    const resB = createMockRes();

    const results = await Promise.allSettled([
      authService.refresh(makeRefreshCookieReq(initialRefreshToken), resA),
      authService.refresh(makeRefreshCookieReq(initialRefreshToken), resB),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejectedReason = rejected[0] as PromiseRejectedResult;
    const responsePayload =
      typeof (rejectedReason.reason as { getResponse?: () => unknown })?.getResponse === 'function'
        ? (rejectedReason.reason as { getResponse: () => Record<string, unknown> }).getResponse()
        : null;
    expect(responsePayload?.message ?? String(rejectedReason.reason)).toContain('refresh_token_reused');

    const rotatedToken = resA.cookies.dairylink_refresh ?? resB.cookies.dairylink_refresh;
    expect(rotatedToken).toBeTruthy();
    expect(rotatedToken).not.toBe(initialRefreshToken);

    const reuseAuditLogs = await prisma.auditLog.findMany({
      where: {
        actorUserId: user.id,
        action: 'refresh_token_reuse_detected',
      },
    });
    expect(reuseAuditLogs).toHaveLength(1);

    const activeTokens = await prisma.refreshToken.findMany({
      where: { userId: user.id, revokedAt: null },
    });
    expect(activeTokens).toHaveLength(0);

    // Because reuse detection revoked the entire token family, the rotated token is also rejected
    const followUpRes = createMockRes();
    await expect(
      authService.refresh(makeRefreshCookieReq(rotatedToken), followUpRes),
    ).rejects.toThrow();
  });

  it('records single-use rotation chain sequentially and revokes active tokens upon stale replay', async () => {
    const tag = randomUUID().slice(0, 8);
    const password = `QaAuthSeq!${tag}#2026`;
    const user = await prisma.user.create({
      data: {
        email: `auth-seq-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(password),
        fullName: `QA Auth Seq ${tag}`,
        role: 'manufacturer_owner',
        mustChangePassword: false,
        status: 'active',
      },
    });
    tracker.userIds.push(user.id);

    const loginRes = createMockRes();
    await authService.login({ email: user.email, password }, loginRes);
    const token1 = loginRes.cookies.dairylink_refresh;

    const refreshRes1 = createMockRes();
    const rotatedSession = await authService.refresh(makeRefreshCookieReq(token1), refreshRes1);
    expect(rotatedSession.accessToken).toBeTruthy();
    const token2 = refreshRes1.cookies.dairylink_refresh;
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    const tokensAfterRotate = await prisma.refreshToken.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(tokensAfterRotate).toHaveLength(2);
    expect(tokensAfterRotate[0].revokedAt).not.toBeNull();
    expect(tokensAfterRotate[0].replacedById).toBe(tokensAfterRotate[1].id);
    expect(tokensAfterRotate[1].revokedAt).toBeNull();

    // Replay stale token1
    const replayRes = createMockRes();
    await expect(
      authService.refresh(makeRefreshCookieReq(token1), replayRes),
    ).rejects.toThrow();

    const activeAfterReplay = await prisma.refreshToken.findMany({
      where: { userId: user.id, revokedAt: null },
    });
    expect(activeAfterReplay).toHaveLength(0);

    // Subsequent refresh using token2 must fail after token-family revocation
    await expect(
      authService.refresh(makeRefreshCookieReq(token2), createMockRes()),
    ).rejects.toThrow();
  });
});
