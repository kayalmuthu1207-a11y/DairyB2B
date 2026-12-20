import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import jwt from 'jsonwebtoken';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

const syntheticAccessSecret = 'k9P2mX7qR4vT8wZ1bN6cY3hJ5lD0gS4fQ2aE7uW9';
const syntheticRefreshSecret = 'm4X8vN2pK6qR1tY5zB9cD3fH7jL0wP4sE8aU2nQ6';

function createMockConfig(nodeEnv = 'test') {
  const values: Record<string, string> = {
    JWT_ACCESS_SECRET: syntheticAccessSecret,
    JWT_REFRESH_SECRET: syntheticRefreshSecret,
    NODE_ENV: nodeEnv,
    COOKIE_SAME_SITE: 'lax',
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

async function createAuthServiceWithMocks(prismaMock: Record<string, unknown>) {
  const mockConfig = createMockConfig();
  const moduleRef = await Test.createTestingModule({
    providers: [
      { provide: PrismaService, useValue: prismaMock },
      { provide: ConfigService, useValue: mockConfig },
      {
        provide: AuthService,
        useFactory: (prisma: PrismaService, config: ConfigService) => new AuthService(prisma, config),
        inject: [PrismaService, ConfigService],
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
});
