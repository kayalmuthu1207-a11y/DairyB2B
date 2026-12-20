import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import type { CookieSameSite } from '../config/env.validation';
import { PrismaService } from '../prisma/prisma.service';

export type UserRole =
  | 'platform_admin'
  | 'manufacturer_owner'
  | 'manufacturer_staff'
  | 'retailer_owner'
  | 'retailer_staff';

export type UserStatus = 'active' | 'disabled';

export interface AuthSession {
  user: Record<string, unknown>;
  accessToken: string;
}

const REFRESH_COOKIE_NAME = 'dairylink_refresh';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getAccessSecret() {
    const secret = this.config.get<string>('JWT_ACCESS_SECRET');
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured.');
    }
    return secret;
  }

  private getRefreshSecret() {
    const secret = this.config.get<string>('JWT_REFRESH_SECRET');
    if (!secret) {
      throw new Error('JWT_REFRESH_SECRET is not configured.');
    }
    return secret;
  }

  private isCookieSecure(): boolean {
    const raw = this.config.get<string>('COOKIE_SECURE')?.trim().toLowerCase();
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    const nodeEnv = this.config.get<string>('NODE_ENV')?.trim() || 'development';
    return nodeEnv === 'production';
  }

  private getCookieSameSite(): CookieSameSite {
    const raw = this.config.get<string>('COOKIE_SAME_SITE')?.trim().toLowerCase();
    if (raw === 'strict' || raw === 'none' || raw === 'lax') {
      return raw;
    }
    return 'lax';
  }

  private getRefreshCookieBaseOptions() {
    const sameSite = this.getCookieSameSite();
    const secure = sameSite === 'none' ? true : this.isCookieSecure();
    return {
      httpOnly: true,
      sameSite,
      secure,
      path: '/',
    } as const;
  }

  private setRefreshCookie(res: any, token: string) {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      ...this.getRefreshCookieBaseOptions(),
      maxAge: REFRESH_TTL_MS,
    });
  }

  private clearRefreshCookie(res: any) {
    if (res && typeof res.clearCookie === 'function') {
      res.clearCookie(REFRESH_COOKIE_NAME, this.getRefreshCookieBaseOptions());
    }
  }

  private signAccessToken(user: {
    id: string;
    email: string;
    role: UserRole;
    businessId: string | null;
    status: UserStatus;
  }) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        businessId: user.businessId,
        status: user.status,
      },
      this.getAccessSecret(),
      { expiresIn: '15m' },
    );
  }

  private signRefreshToken(user: { id: string; email: string; role: UserRole }, tokenId: string) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        type: 'refresh',
        jti: tokenId,
      },
      this.getRefreshSecret(),
      { expiresIn: '7d' },
    );
  }

  private async hashRefreshToken(token: string) {
    return argon2.hash(token);
  }

  public serializeUser(user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    role: UserRole;
    businessId: string | null;
    mustChangePassword: boolean;
    status: UserStatus;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      businessId: user.businessId,
      mustChangePassword: user.mustChangePassword,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  public async getUserById(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('invalid_credentials');
    }

    return user;
  }

  public async getUserFromRequest(req: any) {
    if (req?.__authUser) {
      return req.__authUser;
    }

    const authHeader = req.headers?.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      throw new UnauthorizedException('missing_token');
    }

    let payload: JwtPayload & { sub?: string; type?: string };
    try {
      payload = jwt.verify(token, this.getAccessSecret()) as JwtPayload & {
        sub?: string;
        type?: string;
      };
    } catch {
      throw new UnauthorizedException('invalid_token');
    }

    if (!payload.sub || payload.type === 'refresh') {
      throw new UnauthorizedException('invalid_token');
    }

    const user = await this.getUserById(payload.sub);
    if (user.status === 'disabled') {
      throw new UnauthorizedException('invalid_credentials');
    }

    if (req) {
      req.__authUser = user;
    }

    return user;
  }

  public async register(input: any, res: any): Promise<AuthSession> {
    const email = String(input?.email ?? '').trim().toLowerCase();
    const password = String(input?.password ?? '');
    const role = String(input?.role ?? '');
    const fullName = String(input?.fullName ?? '').trim();

    if (!email || !password || !fullName) {
      throw new BadRequestException('email, password, and fullName are required');
    }

    if (!['manufacturer_owner', 'retailer_owner'].includes(role)) {
      throw new BadRequestException('role must be manufacturer_owner or retailer_owner');
    }

    if (password.length < 12 || password.length > 72) {
      throw new BadRequestException('password must be between 12 and 72 characters');
    }

    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      throw new BadRequestException('password must contain at least one letter and one number');
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('email_in_use');
    }

    const passwordHash = await argon2.hash(password);
    const refreshTokenId = randomUUID();

    const { user, refreshToken } = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          phone: input?.phone ? String(input.phone).trim() : null,
          role: role as UserRole,
          businessId: null,
          mustChangePassword: false,
          status: 'active',
        },
      });

      const signedRefreshToken = this.signRefreshToken(createdUser, refreshTokenId);
      const refreshHash = await this.hashRefreshToken(signedRefreshToken);

      await tx.refreshToken.create({
        data: {
          id: refreshTokenId,
          userId: createdUser.id,
          tokenHash: refreshHash,
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });

      return { user: createdUser, refreshToken: signedRefreshToken };
    });

    const accessToken = this.signAccessToken(user);
    this.setRefreshCookie(res, refreshToken);

    return {
      user: this.serializeUser(user),
      accessToken,
    };
  }

  public async login(input: any, res: any): Promise<AuthSession> {
    const email = String(input?.email ?? '').trim().toLowerCase();
    const password = String(input?.password ?? '');

    if (!email || !password) {
      throw new BadRequestException('email and password are required');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status === 'disabled') {
      throw new UnauthorizedException('invalid_credentials');
    }

    const isValid = await argon2.verify(user.passwordHash, password);
    if (!isValid) {
      throw new UnauthorizedException('invalid_credentials');
    }

    const accessToken = this.signAccessToken(user);
    const refreshTokenId = randomUUID();
    const refreshToken = this.signRefreshToken(user, refreshTokenId);
    const refreshHash = await this.hashRefreshToken(refreshToken);

    await this.prisma.refreshToken.create({
      data: {
        id: refreshTokenId,
        userId: user.id,
        tokenHash: refreshHash,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });

    this.setRefreshCookie(res, refreshToken);

    return {
      user: this.serializeUser(user),
      accessToken,
    };
  }

  public async refresh(req: any, res: any): Promise<AuthSession> {
    const refreshToken = this.getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      throw new UnauthorizedException('missing_refresh_token');
    }

    let payload: JwtPayload & { sub?: string; type?: string; jti?: string };
    try {
      payload = jwt.verify(refreshToken, this.getRefreshSecret()) as JwtPayload & {
        sub?: string;
        type?: string;
        jti?: string;
      };
    } catch {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('invalid_refresh_token');
    }

    if (!payload.sub || payload.type !== 'refresh') {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('invalid_refresh_token');
    }

    const userId = payload.sub;
    const now = new Date();
    const nextTokenId = randomUUID();

    const outcome = await this.prisma.$transaction(async (tx) => {
      // Lock the user row to serialize concurrent refresh rotations for this account.
      await tx.$executeRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.status === 'disabled') {
        return { kind: 'disabled' as const };
      }

      const candidateRows = await tx.refreshToken.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      let matchedRow: (typeof candidateRows)[number] | null = null;
      if (payload.jti) {
        const direct = candidateRows.find((row) => row.id === payload.jti);
        if (direct && (await argon2.verify(direct.tokenHash, refreshToken).catch(() => false))) {
          matchedRow = direct;
        }
      } else {
        for (const row of candidateRows) {
          if (await argon2.verify(row.tokenHash, refreshToken).catch(() => false)) {
            matchedRow = row;
            break;
          }
        }
      }

      if (!matchedRow) {
        return { kind: 'invalid' as const };
      }

      if (matchedRow.revokedAt !== null) {
        // Replay of an already-rotated or revoked token: revoke all active sessions for safety.
        await tx.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            businessId: user.businessId ?? null,
            entityType: 'user',
            entityId: user.id,
            action: 'refresh_token_reuse_detected',
            metadata: { tokenId: matchedRow.id },
          },
        });
        return { kind: 'reused' as const };
      }

      if (matchedRow.expiresAt <= now) {
        return { kind: 'invalid' as const };
      }

      const newRefreshToken = this.signRefreshToken(user, nextTokenId);
      const newHash = await this.hashRefreshToken(newRefreshToken);

      await tx.refreshToken.create({
        data: {
          id: nextTokenId,
          userId: user.id,
          tokenHash: newHash,
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });

      await tx.refreshToken.update({
        where: { id: matchedRow.id },
        data: {
          revokedAt: now,
          replacedById: nextTokenId,
        },
      });

      return {
        kind: 'rotated' as const,
        user,
        newRefreshToken,
      };
    });

    if (outcome.kind === 'reused') {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('refresh_token_reused');
    }
    if (outcome.kind === 'disabled') {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('invalid_credentials');
    }
    if (outcome.kind === 'invalid') {
      this.clearRefreshCookie(res);
      throw new UnauthorizedException('invalid_refresh_token');
    }

    this.setRefreshCookie(res, outcome.newRefreshToken);

    return {
      user: this.serializeUser(outcome.user),
      accessToken: this.signAccessToken(outcome.user),
    };
  }

  public async logout(req: any, res: any) {
    const refreshToken = this.getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      this.clearRefreshCookie(res);
      return;
    }

    try {
      const payload = jwt.verify(refreshToken, this.getRefreshSecret()) as JwtPayload & {
        sub?: string;
        jti?: string;
      };
      const userId = payload.sub;
      if (userId) {
        const activeTokens = await this.prisma.refreshToken.findMany({
          where: {
            userId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            ...(payload.jti ? { id: payload.jti } : {}),
          },
        });

        for (const row of activeTokens) {
          const matches = await argon2.verify(row.tokenHash, refreshToken).catch(() => false);
          if (matches) {
            await this.prisma.refreshToken.update({
              where: { id: row.id },
              data: { revokedAt: new Date() },
            });
          }
        }
      }
    } catch {
      // ignore invalid refresh tokens during logout
    }

    this.clearRefreshCookie(res);
  }

  public async changePassword(userId: string, input: any, res?: any) {
    const currentPassword = String(input?.currentPassword ?? '');
    const nextPassword = String(input?.newPassword ?? '');

    if (!currentPassword || !nextPassword) {
      throw new BadRequestException('currentPassword and newPassword are required');
    }

    const user = await this.getUserById(userId);
    const validCurrent = await argon2.verify(user.passwordHash, currentPassword);
    if (!validCurrent) {
      throw new UnauthorizedException('invalid_credentials');
    }

    if (nextPassword.length < 12 || nextPassword.length > 72) {
      throw new BadRequestException('newPassword must be between 12 and 72 characters');
    }

    if (!/[A-Za-z]/.test(nextPassword) || !/[0-9]/.test(nextPassword)) {
      throw new BadRequestException('newPassword must contain at least one letter and one number');
    }

    const passwordHash = await argon2.hash(nextPassword);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          mustChangePassword: false,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    this.clearRefreshCookie(res);

    return { success: true };
  }

  private getRefreshTokenFromRequest(req: any) {
    const cookieHeader = req.headers?.cookie ?? '';
    const match = cookieHeader
      .split(';')
      .map((item: string) => item.trim())
      .find((item: string) => item.startsWith(`${REFRESH_COOKIE_NAME}=`));

    if (!match) {
      return null;
    }

    const eqIndex = match.indexOf('=');
    return decodeURIComponent(eqIndex >= 0 ? match.slice(eqIndex + 1) : '');
  }
}
