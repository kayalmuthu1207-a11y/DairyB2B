import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import jwt from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AccessService } from '../common/access.service.js';
import { BusinessService } from '../business/business.service.js';
import { CreateStaffDto } from '../business/business.dto.js';
import { MailerService } from '../mailer/mailer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ChangePasswordDto,
  DemoLoginDto,
  ForgotPasswordDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';

const syntheticAccessSecret = 'k9P2mX7qR4vT8wZ1bN6cY3hJ5lD0gS4fQ2aE7uW9';
const syntheticRefreshSecret = 'm4X8vN2pK6qR1tY5zB9cD3fH7jL0wP4sE8aU2nQ6';

function createMockConfig(nodeEnv = 'test', extra: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    JWT_ACCESS_SECRET: syntheticAccessSecret,
    JWT_REFRESH_SECRET: syntheticRefreshSecret,
    NODE_ENV: nodeEnv,
    COOKIE_SAME_SITE: 'lax',
    ...extra,
  };
  return {
    get: vi.fn((key: string) => values[key]),
  };
}

function createMockRes() {
  return {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  };
}

function createMockMailer() {
  return {
    buildActionLink: vi.fn((pathname: string, token: string) => `http://localhost:5173${pathname}?token=${token}`),
    sendMail: vi.fn().mockResolvedValue({ status: 'skipped', mode: 'disabled' }),
  };
}

async function createAuthServiceWithMocks(
  prismaMock: Record<string, unknown>,
  mailerMock: Record<string, unknown> = createMockMailer(),
  configMock: Record<string, unknown> = createMockConfig(),
) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      { provide: PrismaService, useValue: prismaMock },
      { provide: ConfigService, useValue: configMock },
      { provide: MailerService, useValue: mailerMock },
      {
        provide: AuthService,
        useFactory: (prisma: PrismaService, config: ConfigService, mailer: MailerService) =>
          new AuthService(prisma, config, mailer),
        inject: [PrismaService, ConfigService, MailerService],
      },
    ],
  }).compile();

  return moduleRef.get(AuthService);
}

describe('AuthService & Auth DTO validation (isolated)', () => {
  it('enforces registration and password-change complexity rules in DTOs', async () => {
    const shortReg = plainToInstance(RegisterDto, {
      email: 'buyer@example.test',
      fullName: 'Buyer Owner',
      password: 'short1',
      role: 'retailer_owner',
    });
    expect(await validate(shortReg)).not.toHaveLength(0);

    const noNumberReg = plainToInstance(RegisterDto, {
      email: 'buyer@example.test',
      fullName: 'Buyer Owner',
      password: 'LettersOnlyPassword',
      role: 'retailer_owner',
    });
    expect(await validate(noNumberReg)).not.toHaveLength(0);

    const validReg = plainToInstance(RegisterDto, {
      email: 'buyer@example.test',
      fullName: 'Buyer Owner',
      password: 'SyntheticInput99',
      role: 'retailer_owner',
    });
    expect(await validate(validReg)).toHaveLength(0);

    const weakChange = plainToInstance(ChangePasswordDto, {
      currentPassword: 'OldSyntheticValue1',
      newPassword: '123456789012',
    });
    expect(await validate(weakChange)).not.toHaveLength(0);

    const shortStaff = plainToInstance(CreateStaffDto, {
      email: 'staff@example.test',
      fullName: 'Staff User',
      initialPassword: 'Short123',
      assignments: [{ productionUnitId: 'unit-1' }],
    });
    expect(await validate(shortStaff)).not.toHaveLength(0);

    const lettersOnlyStaff = plainToInstance(CreateStaffDto, {
      email: 'staff@example.test',
      fullName: 'Staff User',
      initialPassword: 'OnlyLettersPassword',
      assignments: [{ productionUnitId: 'unit-1' }],
    });
    expect(await validate(lettersOnlyStaff)).not.toHaveLength(0);

    const validStaff = plainToInstance(CreateStaffDto, {
      email: 'staff@example.test',
      fullName: 'Staff User',
      initialPassword: 'ValidStaffPass1',
      assignments: [{ productionUnitId: 'unit-1' }],
    });
    expect(await validate(validStaff)).toHaveLength(0);
  });

  it('rejects weak passwords in AuthService.register without hitting the database', async () => {
    const prismaMock = {
      user: { findUnique: vi.fn() },
    };
    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    await expect(
      authService.register(
        { email: 'mfg@example.test', fullName: 'Mfg Owner', password: 'short1', role: 'manufacturer_owner' },
        res,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();

    await expect(
      authService.register(
        { email: 'mfg@example.test', fullName: 'Mfg Owner', password: 'OnlyLettersValue', role: 'manufacturer_owner' },
        res,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('denies login and bearer verification for disabled users', async () => {
    const syntheticHash = await argon2.hash('SyntheticInput99');
    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-disabled-1',
          email: 'disabled@example.test',
          passwordHash: syntheticHash,
          fullName: 'Disabled Staff',
          phone: null,
          role: 'retailer_staff',
          businessId: 'biz-1',
          mustChangePassword: false,
          status: 'disabled',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
      refreshToken: { create: vi.fn() },
    };
    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    await expect(
      authService.login({ email: 'disabled@example.test', password: 'SyntheticInput99' }, res),
    ).rejects.toThrow(UnauthorizedException);
    expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();

    const token = jwt.sign(
      { sub: 'user-disabled-1', email: 'disabled@example.test', role: 'retailer_staff', status: 'disabled' },
      syntheticAccessSecret,
      { expiresIn: '5m' },
    );
    await expect(
      authService.getUserFromRequest({ headers: { authorization: `Bearer ${token}` } }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('returns safe user objects without passwordHash on serializeUser and login', async () => {
    const syntheticHash = await argon2.hash('SyntheticInput99');
    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-active-1',
          email: 'owner@example.test',
          passwordHash: syntheticHash,
          fullName: 'Owner User',
          phone: null,
          role: 'manufacturer_owner',
          businessId: 'biz-1',
          mustChangePassword: false,
          status: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
      refreshToken: { create: vi.fn().mockResolvedValue({ id: 'rt-1' }) },
    };
    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    const session = await authService.login({ email: 'owner@example.test', password: 'SyntheticInput99' }, res);
    expect(session.user).not.toHaveProperty('passwordHash');
    expect(session.user.email).toBe('owner@example.test');
    expect(typeof session.accessToken).toBe('string');
    expect(res.cookie).toHaveBeenCalledTimes(1);
  });

  it('validates password changes, revokes active refresh tokens, and clears the refresh cookie', async () => {
    const oldHash = await argon2.hash('OldSyntheticValue1');
    const userUpdate = vi.fn().mockResolvedValue({ id: 'user-1' });
    const tokenRevokeMany = vi.fn().mockResolvedValue({ count: 2 });

    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-1',
          email: 'staff@example.test',
          passwordHash: oldHash,
          fullName: 'Staff User',
          phone: null,
          role: 'manufacturer_staff',
          businessId: 'biz-1',
          mustChangePassword: true,
          status: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          user: { update: userUpdate },
          refreshToken: { updateMany: tokenRevokeMany },
        }),
      ),
    };
    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    await expect(
      authService.changePassword('user-1', { currentPassword: 'WrongValue123', newPassword: 'NewSyntheticValue2' }, res),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      authService.changePassword('user-1', { currentPassword: 'OldSyntheticValue1', newPassword: 'weak' }, res),
    ).rejects.toThrow(BadRequestException);

    await expect(
      authService.changePassword(
        'user-1',
        { currentPassword: 'OldSyntheticValue1', newPassword: 'OldSyntheticValue1' },
        res,
      ),
    ).rejects.toThrow(BadRequestException);

    const result = await authService.changePassword(
      'user-1',
      { currentPassword: 'OldSyntheticValue1', newPassword: 'NewSyntheticValue2' },
      res,
    );
    expect(result).toEqual({ success: true });
    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: expect.objectContaining({ mustChangePassword: false }),
      }),
    );
    expect(tokenRevokeMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'user-1', revokedAt: null }),
      }),
    );
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
  });

  it('runs Argon2 verification for unknown accounts during login to mitigate timing enumeration', async () => {
    const prismaMock = {
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      refreshToken: { create: vi.fn() },
    };
    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    await expect(
      authService.login({ email: 'unknown@example.test', password: 'SyntheticInput99' }, res),
    ).rejects.toThrow(UnauthorizedException);
    expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();

    const dummyHash = await (
      authService as unknown as { getDummyPasswordHash: () => Promise<string> }
    ).getDummyPasswordHash();
    expect(dummyHash).toMatch(/^\$argon2/);
  });

  it('rejects weak initial staff passwords in BusinessService.createStaff', async () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@example.test',
      fullName: 'Owner',
      role: 'manufacturer_owner',
      businessId: 'biz-1',
      status: 'active',
    };
    const business = { id: 'biz-1', type: 'manufacturer' };
    const prismaMock = {
      business: { findUnique: vi.fn().mockResolvedValue(business) },
      user: { findUnique: vi.fn() },
    };
    const authMock = {
      getUserById: vi.fn().mockResolvedValue(owner),
    };
    const businessService = new BusinessService(
      prismaMock as unknown as PrismaService,
      authMock as unknown as AuthService,
      {} as unknown as AccessService,
    );

    await expect(
      businessService.createStaff('owner-1', {
        email: 'staff@example.test',
        fullName: 'Staff User',
        initialPassword: 'Short123',
        assignments: [{ productionUnitId: 'unit-1' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it('validates DTOs for forgot-password, reset-password, and verify-email', async () => {
    const badReset = plainToInstance(ResetPasswordDto, {
      token: 'some-token',
      newPassword: 'short',
    });
    expect((await validate(badReset)).length).toBeGreaterThan(0);

    const badForgot = plainToInstance(ForgotPasswordDto, { email: 'not-an-email' });
    expect((await validate(badForgot)).length).toBeGreaterThan(0);

    const emptyVerify = plainToInstance(VerifyEmailDto, { token: '   ' });
    expect((await validate(emptyVerify)).length).toBeGreaterThan(0);
  });

  it('returns identical forgotPassword responses for unknown, disabled, and active users without crashing on mailer errors', async () => {
    const mailerMock = createMockMailer();
    mailerMock.sendMail.mockResolvedValueOnce({
      status: 'failed',
      mode: 'smtp',
      reason: 'smtp_connection_refused',
    });

    const activeUser = {
      id: 'user-active',
      email: 'active@example.test',
      fullName: 'Active Owner',
      status: 'active',
    };

    const actionCreate = vi.fn().mockResolvedValue({ id: 'tok-1' });
    const actionRevoke = vi.fn().mockResolvedValue({ count: 0 });
    const auditCreate = vi.fn().mockResolvedValue({ id: 'audit-1' });

    const prismaMock = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ ...activeUser, status: 'disabled' })
          .mockResolvedValueOnce(activeUser),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          authActionToken: { updateMany: actionRevoke, create: actionCreate },
          auditLog: { create: auditCreate },
        }),
      ),
    };

    const authService = await createAuthServiceWithMocks(prismaMock, mailerMock);
    const rUnknown = await authService.forgotPassword({ email: 'nobody@example.test' });
    const rDisabled = await authService.forgotPassword({ email: 'disabled@example.test' });
    const rActive = await authService.forgotPassword({ email: 'active@example.test' });

    expect(rUnknown).toEqual(rDisabled);
    expect(rDisabled).toEqual(rActive);
    expect(actionRevoke).toHaveBeenCalledTimes(1);
    expect(actionCreate).toHaveBeenCalledTimes(1);
    expect(mailerMock.sendMail).toHaveBeenCalledTimes(1);

    const createdHash = actionCreate.mock.calls[0][0].data.tokenHash as string;
    expect(createdHash).toMatch(/^[a-f0-9]{64}$/);
    const mailUrl = mailerMock.buildActionLink.mock.calls[0][1] as string;
    expect(createHash('sha256').update(mailUrl).digest('hex')).toBe(createdHash);
  });

  it('rejects expired, used, revoked, and same-password reset attempts and completes valid reset cleanly', async () => {
    const rawToken = 'r'.repeat(64);
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const currentHash = await argon2.hash('CurrentPass123');
    const future = new Date(Date.now() + 60_000);
    const past = new Date(Date.now() - 60_000);

    const prismaMock = {
      authActionToken: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 't1',
            userId: 'u1',
            purpose: 'password_reset',
            tokenHash,
            expiresAt: past,
            usedAt: null,
            revokedAt: null,
            user: { id: 'u1', status: 'active', passwordHash: currentHash },
          })
          .mockResolvedValueOnce({
            id: 't2',
            userId: 'u1',
            purpose: 'password_reset',
            tokenHash,
            expiresAt: future,
            usedAt: new Date(),
            revokedAt: null,
            user: { id: 'u1', status: 'active', passwordHash: currentHash },
          })
          .mockResolvedValueOnce({
            id: 't3',
            userId: 'u1',
            purpose: 'password_reset',
            tokenHash,
            expiresAt: future,
            usedAt: null,
            revokedAt: new Date(),
            user: { id: 'u1', status: 'active', passwordHash: currentHash },
          })
          .mockResolvedValueOnce({
            id: 't4',
            userId: 'u1',
            purpose: 'password_reset',
            tokenHash,
            expiresAt: future,
            usedAt: null,
            revokedAt: null,
            user: { id: 'u1', status: 'active', passwordHash: currentHash },
          })
          .mockResolvedValueOnce({
            id: 't5',
            userId: 'u1',
            purpose: 'password_reset',
            tokenHash,
            expiresAt: future,
            usedAt: null,
            revokedAt: null,
            user: { id: 'u1', status: 'active', passwordHash: currentHash },
          }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          authActionToken: {
            updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }),
          },
          user: { update: vi.fn().mockResolvedValue({}) },
          refreshToken: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        }),
      ),
    };

    const authService = await createAuthServiceWithMocks(prismaMock);
    const res = createMockRes();

    await expect(
      authService.resetPassword({ token: rawToken, newPassword: 'NewValidPass123' }, res),
    ).rejects.toThrow(BadRequestException);
    await expect(
      authService.resetPassword({ token: rawToken, newPassword: 'NewValidPass123' }, res),
    ).rejects.toThrow(BadRequestException);
    await expect(
      authService.resetPassword({ token: rawToken, newPassword: 'NewValidPass123' }, res),
    ).rejects.toThrow(BadRequestException);
    await expect(
      authService.resetPassword({ token: rawToken, newPassword: 'CurrentPass123' }, res),
    ).rejects.toThrow(BadRequestException);

    const ok = await authService.resetPassword({ token: rawToken, newPassword: 'NewValidPass123' }, res);
    expect(ok).toEqual({ success: true });
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
  });

  it('verifies emails, guards resendVerification responses, and revokes all user sessions on logoutAll', async () => {
    const rawToken = 'v'.repeat(64);
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const future = new Date(Date.now() + 60_000);
    const mailerMock = createMockMailer();

    const userUpdate = vi.fn().mockResolvedValue({});
    const refreshUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
    const tokenCreate = vi.fn().mockResolvedValue({});

    const prismaMock = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 'u1', status: 'active' }) // logoutAll getUserById
          .mockResolvedValueOnce(null) // resend missing
          .mockResolvedValueOnce({ id: 'u2', status: 'active', emailVerifiedAt: new Date() }) // resend verified
          .mockResolvedValueOnce({
            id: 'u3',
            email: 'unverified@example.test',
            fullName: 'Unverified',
            status: 'active',
            emailVerifiedAt: null,
          }),
      },
      authActionToken: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: 'ev-1',
          userId: 'u3',
          purpose: 'email_verification',
          tokenHash,
          expiresAt: future,
          usedAt: null,
          revokedAt: null,
          user: { id: 'u3', status: 'active', emailVerifiedAt: null },
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          authActionToken: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            create: tokenCreate,
          },
          user: { update: userUpdate },
          refreshToken: { updateMany: refreshUpdateMany },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        }),
      ),
    };

    const authService = await createAuthServiceWithMocks(prismaMock, mailerMock);
    const res = createMockRes();

    const logoutAllResult = await authService.logoutAll('u1', res);
    expect(logoutAllResult).toEqual({ success: true });
    expect(refreshUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u1', revokedAt: null }),
      }),
    );
    expect(res.clearCookie).toHaveBeenCalledTimes(1);

    const resendMissing = await authService.resendVerification({ email: 'missing@example.test' });
    const resendVerified = await authService.resendVerification({ email: 'verified@example.test' });
    const resendEligible = await authService.resendVerification({ email: 'unverified@example.test' });

    expect(resendMissing).toEqual(resendVerified);
    expect(resendVerified).toEqual(resendEligible);
    expect(tokenCreate).toHaveBeenCalledTimes(1);
    expect(mailerMock.sendMail).toHaveBeenCalledTimes(1);

    const verifyResult = await authService.verifyEmail({ token: rawToken });
    expect(verifyResult.success).toBe(true);
    expect(verifyResult.emailVerifiedAt).toBeTruthy();
    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u3' },
        data: expect.objectContaining({ emailVerifiedAt: expect.any(Date) }),
      }),
    );
  });

  it('HTML-escapes user fullName in HTML auth email templates while preserving plain-text greeting', async () => {
    const mailerMock = createMockMailer();
    const xssFullName = '<script>alert(1)</script> & "Dairy" \'Farm\'';
    const expectedEscaped =
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Dairy&quot; &#39;Farm&#39;';

    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-html',
          email: 'html@example.test',
          fullName: xssFullName,
          status: 'active',
          emailVerifiedAt: null,
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          authActionToken: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            create: vi.fn().mockResolvedValue({ id: 'tok-html' }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        }),
      ),
    };

    const authService = await createAuthServiceWithMocks(prismaMock, mailerMock);
    await authService.forgotPassword({ email: 'html@example.test' });
    await authService.resendVerification({ email: 'html@example.test' });

    expect(mailerMock.sendMail).toHaveBeenCalledTimes(2);
    for (const call of mailerMock.sendMail.mock.calls) {
      const mailArg = call[0] as { text: string; html: string };
      expect(mailArg.html).toContain(`<p>Hello ${expectedEscaped},</p>`);
      expect(mailArg.html).not.toContain('<script>');
      expect(mailArg.text).toContain(`Hello ${xssFullName},`);
    }
  });

  it('hides unprovisioned demo roles, rejects platform_admin demo escalation, and issues restricted sessions only for provisioned demo accounts', async () => {
    const disabledService = await createAuthServiceWithMocks({ user: { findUnique: vi.fn() } });
    await expect(disabledService.getDemoStatus()).resolves.toEqual({ enabled: false, roles: [] });
    await expect(
      disabledService.demoLogin({ role: 'manufacturer' }, createMockRes()),
    ).rejects.toThrow(UnauthorizedException);

    const badDto = plainToInstance(DemoLoginDto, { role: 'platform_admin' });
    expect((await validate(badDto)).length).toBeGreaterThan(0);

    const mfgDemoPass = 'SyntheticMfgPreview91!';
    const retDemoPass = 'SyntheticRetPreview92!';
    const mfgHash = await argon2.hash(mfgDemoPass);
    const demoConfig = createMockConfig('production', {
      INITIAL_ADMIN_EMAIL: 'admin@dairylink.local',
      DEMO_LOGIN_ENABLED: 'true',
      DEMO_MANUFACTURER_EMAIL: 'demo.manufacturer@dairylink.demo',
      DEMO_MANUFACTURER_PASSWORD: mfgDemoPass,
      DEMO_RETAILER_EMAIL: 'demo.retailer@dairylink.demo',
      DEMO_RETAILER_PASSWORD: retDemoPass,
    });

    const mfgDbUser = {
      id: 'demo-mfg-1',
      email: 'demo.manufacturer@dairylink.demo',
      passwordHash: mfgHash,
      fullName: 'Aarav Demo',
      phone: null,
      role: 'manufacturer_owner' as const,
      businessId: 'demo-biz-mfg',
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      status: 'active' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      business: { status: 'approved' },
    };

    const prismaMock = {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
          if (where.email === 'demo.manufacturer@dairylink.demo' || where.id === 'demo-mfg-1') {
            return mfgDbUser;
          }
          // Retailer intentionally unprovisioned
          return null;
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          refreshToken: { create: vi.fn().mockResolvedValue({ id: 'rt-demo-1' }) },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        }),
      ),
    };

    const authService = await createAuthServiceWithMocks(prismaMock, createMockMailer(), demoConfig);
    const status = await authService.getDemoStatus();
    expect(status.enabled).toBe(true);
    expect(status.roles).toHaveLength(1);
    expect(status.roles[0]?.role).toBe('manufacturer');
    expect(JSON.stringify(status)).not.toContain('demo.manufacturer@dairylink.demo');
    expect(JSON.stringify(status)).not.toContain(mfgDemoPass);

    const res = createMockRes();
    const session = await authService.demoLogin({ role: 'manufacturer' }, res);
    expect(session.user.isDemo).toBe(true);
    expect(session.user).not.toHaveProperty('passwordHash');
    expect(res.cookie).toHaveBeenCalledTimes(1);

    await expect(
      authService.demoLogin({ role: 'retailer' }, createMockRes()),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      authService.changePassword('demo-mfg-1', {
        currentPassword: mfgDemoPass,
        newPassword: 'AnotherStrongPass1',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(authService.logoutAll('demo-mfg-1')).rejects.toThrow(ForbiddenException);
  });
});
