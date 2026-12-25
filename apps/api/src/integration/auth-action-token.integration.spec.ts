import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRes, makeRefreshCookieReq } from './fixtures.helper.js';
import {
  assertIsolatedQaDatabase,
  cleanupQaRecords,
  createCleanupTracker,
  createQaPrismaService,
  createQaServices,
  getApplicationRowCounts,
} from './test-db.helper.js';

function extractActionTokenFromMail(text: string): string {
  const urlMatch = text.match(/https?:\/\/[^\s]+/);
  if (!urlMatch) {
    throw new Error('Expected action link URL in mail text.');
  }
  const token = new URL(urlMatch[0]).searchParams.get('token');
  if (!token) {
    throw new Error('Expected token query parameter in action URL.');
  }
  return token;
}

describe('Integration: Auth password reset, email verification, and logout-all (dairylink_test)', () => {
  const prisma = createQaPrismaService();
  const { authService, mailerService } = createQaServices(prisma);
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
    vi.restoreAllMocks();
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

  it('stores only hashed reset tokens, rotates password once under concurrency, and revokes active sessions', async () => {
    const tag = randomUUID().slice(0, 8);
    const oldPassword = `OldQaPass!${tag}1`;
    const newPassword = `NewQaPass!${tag}2`;
    const user = await prisma.user.create({
      data: {
        email: `reset-flow-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(oldPassword),
        fullName: `QA Reset ${tag}`,
        role: 'retailer_owner',
        mustChangePassword: true,
        status: 'active',
      },
    });
    tracker.userIds.push(user.id);

    const loginRes = createMockRes();
    await authService.login({ email: user.email, password: oldPassword }, loginRes);
    const preResetRefreshToken = loginRes.cookies.dairylink_refresh;
    expect(preResetRefreshToken).toBeTruthy();

    const mailSpy = vi.spyOn(mailerService, 'sendMail');
    const forgotResp = await authService.forgotPassword({ email: user.email });
    expect(forgotResp.success).toBe(true);
    expect(mailSpy).toHaveBeenCalledTimes(1);

    const rawToken = extractActionTokenFromMail(mailSpy.mock.calls[0][0].text);
    const expectedHash = createHash('sha256').update(rawToken).digest('hex');

    const dbToken = await prisma.authActionToken.findUnique({ where: { tokenHash: expectedHash } });
    expect(dbToken).toBeTruthy();
    expect(dbToken?.tokenHash).not.toBe(rawToken);
    expect(dbToken?.purpose).toBe('password_reset');

    const resA = createMockRes();
    const resB = createMockRes();
    const concurrentResults = await Promise.allSettled([
      authService.resetPassword({ token: rawToken, newPassword }, resA),
      authService.resetPassword({ token: rawToken, newPassword }, resB),
    ]);

    const fulfilled = concurrentResults.filter((r) => r.status === 'fulfilled');
    const rejected = concurrentResults.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const updatedUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updatedUser?.mustChangePassword).toBe(false);

    const activeAfterReset = await prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(activeAfterReset).toBe(0);

    await expect(
      authService.login({ email: user.email, password: oldPassword }, createMockRes()),
    ).rejects.toThrow(UnauthorizedException);

    const newLoginRes = createMockRes();
    const newSession = await authService.login({ email: user.email, password: newPassword }, newLoginRes);
    expect(newSession.accessToken).toBeTruthy();

    await expect(
      authService.refresh(makeRefreshCookieReq(preResetRefreshToken), createMockRes()),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('registers with verification token, resends cleanly, verifies only the target user, and allows login either way', async () => {
    const tag = randomUUID().slice(0, 8);
    const password = `VerifyPass!${tag}1`;
    const mailSpy = vi.spyOn(mailerService, 'sendMail');

    const otherUser = await prisma.user.create({
      data: {
        email: `other-unverified-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(password),
        fullName: `Other User ${tag}`,
        role: 'retailer_owner',
        mustChangePassword: false,
        status: 'active',
      },
    });
    tracker.userIds.push(otherUser.id);

    const regSession = await authService.register(
      {
        email: `verify-target-${tag}@qa-test.invalid`,
        password,
        fullName: `Verify Target ${tag}`,
        role: 'manufacturer_owner',
      },
      createMockRes(),
    );
    const targetUserId = String(regSession.user.id);
    tracker.userIds.push(targetUserId);

    expect(regSession.user.emailVerifiedAt).toBeNull();
    expect(mailSpy).toHaveBeenCalledTimes(1);
    const initialToken = extractActionTokenFromMail(mailSpy.mock.calls[0][0].text);

    // Login still works before email verification
    const preVerifyLogin = await authService.login(
      { email: `verify-target-${tag}@qa-test.invalid`, password },
      createMockRes(),
    );
    expect(preVerifyLogin.accessToken).toBeTruthy();

    await authService.resendVerification({ email: `verify-target-${tag}@qa-test.invalid` });
    expect(mailSpy).toHaveBeenCalledTimes(2);
    const latestToken = extractActionTokenFromMail(mailSpy.mock.calls[1][0].text);
    expect(latestToken).not.toBe(initialToken);

    // Initial token was revoked by resendVerification
    await expect(authService.verifyEmail({ token: initialToken })).rejects.toThrow();

    const verified = await authService.verifyEmail({ token: latestToken });
    expect(verified.success).toBe(true);
    expect(verified.emailVerifiedAt).toBeTruthy();

    const dbTarget = await prisma.user.findUnique({ where: { id: targetUserId } });
    const dbOther = await prisma.user.findUnique({ where: { id: otherUser.id } });
    expect(dbTarget?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(dbOther?.emailVerifiedAt).toBeNull();

    // Resend after verification should not dispatch another mail
    await authService.resendVerification({ email: `verify-target-${tag}@qa-test.invalid` });
    expect(mailSpy).toHaveBeenCalledTimes(2);
  });

  it('revokes all sessions for the current user on logoutAll without affecting other users', async () => {
    const tag = randomUUID().slice(0, 8);
    const password = `SessionPass!${tag}1`;

    const userA = await prisma.user.create({
      data: {
        email: `logoutall-a-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(password),
        fullName: `User A ${tag}`,
        role: 'retailer_owner',
        mustChangePassword: false,
        status: 'active',
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `logoutall-b-${tag}@qa-test.invalid`,
        passwordHash: await argon2.hash(password),
        fullName: `User B ${tag}`,
        role: 'retailer_owner',
        mustChangePassword: false,
        status: 'active',
      },
    });
    tracker.userIds.push(userA.id, userB.id);

    const resA1 = createMockRes();
    const resA2 = createMockRes();
    const resB1 = createMockRes();

    await authService.login({ email: userA.email, password }, resA1);
    await authService.login({ email: userA.email, password }, resA2);
    await authService.login({ email: userB.email, password }, resB1);

    const cookieA1 = resA1.cookies.dairylink_refresh;
    const cookieA2 = resA2.cookies.dairylink_refresh;
    const cookieB1 = resB1.cookies.dairylink_refresh;

    const logoutAllRes = createMockRes();
    const result = await authService.logoutAll(userA.id, logoutAllRes);
    expect(result).toEqual({ success: true });

    await expect(
      authService.refresh(makeRefreshCookieReq(cookieA1), createMockRes()),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      authService.refresh(makeRefreshCookieReq(cookieA2), createMockRes()),
    ).rejects.toThrow(UnauthorizedException);

    const refreshedB = await authService.refresh(makeRefreshCookieReq(cookieB1), createMockRes());
    expect(refreshedB.accessToken).toBeTruthy();

    const audit = await prisma.auditLog.findFirst({
      where: { actorUserId: userA.id, action: 'logout_all_sessions' },
    });
    expect(audit).toBeTruthy();
  });
});
