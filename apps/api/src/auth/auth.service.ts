import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { CookieSameSite } from '../config/env.validation.js';
import { MailerService } from '../mailer/mailer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type UserRole =
  | 'platform_admin'
  | 'manufacturer_owner'
  | 'manufacturer_staff'
  | 'retailer_owner'
  | 'retailer_staff';

export type UserStatus = 'active' | 'disabled';
export type ActionTokenPurpose = 'password_reset' | 'email_verification';

export interface AuthSession {
  user: Record<string, unknown>;
  accessToken: string;
}

const REFRESH_COOKIE_NAME = 'dairylink_refresh';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account exists for that email address, password reset instructions have been sent.';
const GENERIC_RESEND_VERIFICATION_MESSAGE =
  'If an eligible unverified account exists for that email address, a verification email has been sent.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mailer: MailerService,
  ) {}

  private getDummyPasswordHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash('DairyLink-Dummy-Timing-Guard-v1');
    }
    return this.dummyHashPromise;
  }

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

  private assertValidPasswordPolicy(password: string, fieldName: 'password' | 'newPassword') {
    if (password.length < 12 || password.length > 72) {
      throw new BadRequestException(`${fieldName} must be between 12 and 72 characters`);
    }

    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      throw new BadRequestException(`${fieldName} must contain at least one letter and one number`);
    }
  }

  private hashActionToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async issueActionToken(
    tx: any,
    userId: string,
    purpose: ActionTokenPurpose,
    ttlMs: number,
    now = new Date(),
  ) {
    await tx.authActionToken.updateMany({
      where: {
        userId,
        purpose,
        usedAt: null,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashActionToken(rawToken);
    const expiresAt = new Date(now.getTime() + ttlMs);

    await tx.authActionToken.create({
      data: {
        userId,
        purpose,
        tokenHash,
        expiresAt,
      },
    });

    return { rawToken, expiresAt };
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private async dispatchAuthActionEmail(options: {
    to: string;
    subject: string;
    template: 'password_reset' | 'email_verification';
    failureLabel: string;
    text: string;
    html: string;
  }) {
    try {
      const result = await this.mailer.sendMail({
        to: options.to,
        subject: options.subject,
        template: options.template,
        text: options.text,
        html: options.html,
      });
      if (result.status === 'failed') {
        this.logger.warn(
          `${options.failureLabel} dispatch failed (${result.reason ?? 'unknown_error'}).`,
        );
      }
    } catch {
      this.logger.warn(`${options.failureLabel} dispatch threw an unexpected error.`);
    }
  }

  private async sendPasswordResetEmail(email: string, fullName: string, rawToken: string) {
    const resetUrl = this.mailer.buildActionLink('/reset-password', rawToken);
    const displayName = fullName || 'there';
    const escapedName = this.escapeHtml(displayName);
    await this.dispatchAuthActionEmail({
      to: email,
      subject: 'Reset your DairyLink password',
      template: 'password_reset',
      failureLabel: 'Password reset email',
      text: [
        `Hello ${displayName},`,
        '',
        'We received a request to reset your DairyLink account password.',
        'Open the link below within 30 minutes to choose a new password:',
        resetUrl,
        '',
        'If you did not request a password reset, you can safely ignore this message.',
      ].join('\n'),
      html: [
        `<p>Hello ${escapedName},</p>`,
        '<p>We received a request to reset your DairyLink account password. This link expires in 30 minutes.</p>',
        `<p><a href="${resetUrl}">Reset your password</a></p>`,
        '<p>If you did not request a password reset, you can safely ignore this email.</p>',
      ].join(''),
    });
  }

  private async sendVerificationEmail(email: string, fullName: string, rawToken: string) {
    const verifyUrl = this.mailer.buildActionLink('/verify-email', rawToken);
    const displayName = fullName || 'there';
    const escapedName = this.escapeHtml(displayName);
    await this.dispatchAuthActionEmail({
      to: email,
      subject: 'Verify your DairyLink email address',
      template: 'email_verification',
      failureLabel: 'Email verification',
      text: [
        `Hello ${displayName},`,
        '',
        'Please verify your email address for your DairyLink account within 24 hours:',
        verifyUrl,
        '',
        'If you did not create or request this verification, you can safely ignore this message.',
      ].join('\n'),
      html: [
        `<p>Hello ${escapedName},</p>`,
        '<p>Please verify your email address for your DairyLink account. This link expires in 24 hours.</p>',
        `<p><a href="${verifyUrl}">Verify email address</a></p>`,
        '<p>If you did not request this verification, you can safely ignore this email.</p>',
      ].join(''),
    });
  }

  public serializeUser(user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    role: UserRole;
    businessId: string | null;
    mustChangePassword: boolean;
    emailVerifiedAt?: Date | null;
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
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      isDemo: this.isDemoEmail(user.email),
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private getDemoConfig() {
    const enabled =
      this.config.get<string>('DEMO_LOGIN_ENABLED')?.trim().toLowerCase() === 'true';
    const adminEmail = (this.config.get<string>('INITIAL_ADMIN_EMAIL') ?? '').trim().toLowerCase();
    const manufacturerEmail = (this.config.get<string>('DEMO_MANUFACTURER_EMAIL') ?? '')
      .trim()
      .toLowerCase();
    const manufacturerPassword = this.config.get<string>('DEMO_MANUFACTURER_PASSWORD') ?? '';
    const retailerEmail = (this.config.get<string>('DEMO_RETAILER_EMAIL') ?? '')
      .trim()
      .toLowerCase();
    const retailerPassword = this.config.get<string>('DEMO_RETAILER_PASSWORD') ?? '';

    return {
      enabled,
      adminEmail,
      roles: [
        {
          role: 'manufacturer' as const,
          expectedUserRole: 'manufacturer_owner' as const,
          email: manufacturerEmail,
          password: manufacturerPassword,
          label: 'Manufacturer Demo',
          description: 'Explore fictional Sunrise Demo Dairy catalogue, units, batches, and order dispatch.',
        },
        {
          role: 'retailer' as const,
          expectedUserRole: 'retailer_owner' as const,
          email: retailerEmail,
          password: retailerPassword,
          label: 'Retailer Demo',
          description: 'Explore fictional Valley Demo Grocers discovery, pricing tiers, credit, and orders.',
        },
      ],
    };
  }

  public getConfiguredDemoEmails() {
    const cfg = this.getDemoConfig();
    return {
      enabled: cfg.enabled,
      manufacturerEmail: cfg.roles[0].email,
      retailerEmail: cfg.roles[1].email,
    };
  }

  public isDemoEmail(email: string | null | undefined): boolean {
    const normalized = String(email ?? '').trim().toLowerCase();
    if (!normalized) {
      return false;
    }
    const cfg = this.getDemoConfig();
    if (!cfg.enabled || (cfg.adminEmail && normalized === cfg.adminEmail)) {
      return false;
    }
    return cfg.roles.some(
      (entry) => Boolean(entry.email && entry.password) && entry.email === normalized,
    );
  }

  public async getDemoStatus() {
    const cfg = this.getDemoConfig();
    if (!cfg.enabled) {
      return { enabled: false, roles: [] as Array<{ role: 'manufacturer' | 'retailer'; label: string; description: string }> };
    }

    const availableRoles: Array<{ role: 'manufacturer' | 'retailer'; label: string; description: string }> = [];

    for (const entry of cfg.roles) {
      if (!entry.email || !entry.password || (cfg.adminEmail && entry.email === cfg.adminEmail)) {
        continue;
      }

      const account = await this.prisma.user.findUnique({
        where: { email: entry.email },
        select: {
          role: true,
          status: true,
          businessId: true,
          mustChangePassword: true,
          business: { select: { status: true } },
        },
      });

      if (
        account &&
        account.status === 'active' &&
        account.role !== 'platform_admin' &&
        account.role === entry.expectedUserRole &&
        !account.mustChangePassword &&
        Boolean(account.businessId) &&
        account.business?.status === 'approved'
      ) {
        availableRoles.push({
          role: entry.role,
          label: entry.label,
          description: entry.description,
        });
      }
    }

    return {
      enabled: availableRoles.length > 0,
      roles: availableRoles,
    };
  }

  public async demoLogin(input: { role?: string }, res: any): Promise<AuthSession> {
    const requestedRole = String(input?.role ?? '').trim();
    if (requestedRole !== 'manufacturer' && requestedRole !== 'retailer') {
      throw new BadRequestException('role must be manufacturer or retailer');
    }

    const cfg = this.getDemoConfig();
    const entry = cfg.roles.find((item) => item.role === requestedRole);
    if (
      !cfg.enabled ||
      !entry ||
      !entry.email ||
      !entry.password ||
      (cfg.adminEmail && entry.email === cfg.adminEmail)
    ) {
      throw new UnauthorizedException('demo_login_unavailable');
    }

    const user = await this.prisma.user.findUnique({
      where: { email: entry.email },
      include: { business: { select: { status: true } } },
    });

    const targetHash = user?.passwordHash ?? (await this.getDummyPasswordHash());
    const validPassword = await argon2.verify(targetHash, entry.password).catch(() => false);

    if (
      !user ||
      !validPassword ||
      user.status !== 'active' ||
      user.role === 'platform_admin' ||
      user.role !== entry.expectedUserRole ||
      user.mustChangePassword ||
      !user.businessId ||
      user.business?.status !== 'approved'
    ) {
      throw new UnauthorizedException('demo_login_unavailable');
    }

    const accessToken = this.signAccessToken(user);
    const refreshTokenId = randomUUID();
    const refreshToken = this.signRefreshToken(user, refreshTokenId);
    const refreshHash = await this.hashRefreshToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: refreshTokenId,
          userId: user.id,
          tokenHash: refreshHash,
          expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          businessId: user.businessId,
          action: 'demo_login',
          entityType: 'user',
          entityId: user.id,
          metadata: { demoRole: requestedRole },
        },
      });
    });

    this.setRefreshCookie(res, refreshToken);

    return {
      user: this.serializeUser(user),
      accessToken,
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

    this.assertValidPasswordPolicy(password, 'password');

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('email_in_use');
    }

    const passwordHash = await argon2.hash(password);
    const refreshTokenId = randomUUID();

    const { user, refreshToken, verificationToken } = await this.prisma.$transaction(async (tx) => {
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

      const issuedVerification = await this.issueActionToken(
        tx,
        createdUser.id,
        'email_verification',
        EMAIL_VERIFICATION_TTL_MS,
      );

      return {
        user: createdUser,
        refreshToken: signedRefreshToken,
        verificationToken: issuedVerification.rawToken,
      };
    });

    await this.sendVerificationEmail(user.email, user.fullName, verificationToken);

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
    const targetHash = user?.passwordHash ?? (await this.getDummyPasswordHash());
    const isValid = await argon2.verify(targetHash, password).catch(() => false);
    if (!user || user.status === 'disabled' || !isValid) {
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
    if (this.isDemoEmail(user.email)) {
      throw new ForbiddenException('demo_read_only');
    }
    const validCurrent = await argon2.verify(user.passwordHash, currentPassword);
    if (!validCurrent) {
      throw new UnauthorizedException('invalid_credentials');
    }

    this.assertValidPasswordPolicy(nextPassword, 'newPassword');

    if (nextPassword === currentPassword) {
      throw new BadRequestException('newPassword must be different from your current password');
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

  public async forgotPassword(input: { email?: string }) {
    const email = String(input?.email ?? '').trim().toLowerCase();
    if (!email) {
      throw new BadRequestException('email is required');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'active' || this.isDemoEmail(user.email)) {
      return {
        success: true,
        message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      };
    }

    const issued = await this.prisma.$transaction(async (tx) => {
      const token = await this.issueActionToken(
        tx,
        user.id,
        'password_reset',
        PASSWORD_RESET_TTL_MS,
      );

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          businessId: user.businessId ?? null,
          action: 'password_reset_requested',
          entityType: 'user',
          entityId: user.id,
          metadata: { purpose: 'password_reset' },
        },
      });

      return token;
    });

    await this.sendPasswordResetEmail(user.email, user.fullName, issued.rawToken);

    return {
      success: true,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    };
  }

  public async resetPassword(input: { token?: string; newPassword?: string }, res?: any) {
    const rawToken = String(input?.token ?? '').trim();
    const nextPassword = String(input?.newPassword ?? '');

    if (!rawToken || !nextPassword) {
      throw new BadRequestException('token and newPassword are required');
    }

    this.assertValidPasswordPolicy(nextPassword, 'newPassword');

    const tokenHash = this.hashActionToken(rawToken);
    const now = new Date();
    const tokenRow = await this.prisma.authActionToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !tokenRow ||
      tokenRow.purpose !== 'password_reset' ||
      tokenRow.usedAt ||
      tokenRow.revokedAt ||
      tokenRow.expiresAt.getTime() <= now.getTime() ||
      tokenRow.user.status !== 'active'
    ) {
      throw new BadRequestException('invalid_or_expired_token');
    }

    const matchesCurrent = await argon2.verify(tokenRow.user.passwordHash, nextPassword);
    if (matchesCurrent) {
      throw new BadRequestException('newPassword must be different from your current password');
    }

    const passwordHash = await argon2.hash(nextPassword);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authActionToken.updateMany({
        where: {
          id: tokenRow.id,
          purpose: 'password_reset',
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        throw new BadRequestException('invalid_or_expired_token');
      }

      await tx.authActionToken.updateMany({
        where: {
          userId: tokenRow.userId,
          purpose: 'password_reset',
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id: tokenRow.userId },
        data: {
          passwordHash,
          mustChangePassword: false,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId: tokenRow.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: tokenRow.userId,
          businessId: tokenRow.user.businessId ?? null,
          action: 'password_reset_completed',
          entityType: 'user',
          entityId: tokenRow.userId,
          metadata: { refreshTokensRevoked: true },
        },
      });
    });

    this.clearRefreshCookie(res);

    return { success: true };
  }

  public async verifyEmail(input: { token?: string }) {
    const rawToken = String(input?.token ?? '').trim();
    if (!rawToken) {
      throw new BadRequestException('invalid_or_expired_token');
    }

    const tokenHash = this.hashActionToken(rawToken);
    const now = new Date();
    const tokenRow = await this.prisma.authActionToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !tokenRow ||
      tokenRow.purpose !== 'email_verification' ||
      tokenRow.usedAt ||
      tokenRow.revokedAt ||
      tokenRow.expiresAt.getTime() <= now.getTime() ||
      tokenRow.user.status !== 'active'
    ) {
      throw new BadRequestException('invalid_or_expired_token');
    }

    const verifiedAt = tokenRow.user.emailVerifiedAt ?? now;

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authActionToken.updateMany({
        where: {
          id: tokenRow.id,
          purpose: 'email_verification',
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        throw new BadRequestException('invalid_or_expired_token');
      }

      await tx.authActionToken.updateMany({
        where: {
          userId: tokenRow.userId,
          purpose: 'email_verification',
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id: tokenRow.userId },
        data: { emailVerifiedAt: verifiedAt },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: tokenRow.userId,
          businessId: tokenRow.user.businessId ?? null,
          action: 'email_verified',
          entityType: 'user',
          entityId: tokenRow.userId,
          metadata: { alreadyVerified: Boolean(tokenRow.user.emailVerifiedAt) },
        },
      });
    });

    return {
      success: true,
      emailVerifiedAt: verifiedAt.toISOString(),
    };
  }

  public async resendVerification(input: { email?: string }) {
    const email = String(input?.email ?? '').trim().toLowerCase();
    if (!email) {
      throw new BadRequestException('email is required');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'active' || user.emailVerifiedAt || this.isDemoEmail(user.email)) {
      return {
        success: true,
        message: GENERIC_RESEND_VERIFICATION_MESSAGE,
      };
    }

    const issued = await this.prisma.$transaction(async (tx) => {
      const token = await this.issueActionToken(
        tx,
        user.id,
        'email_verification',
        EMAIL_VERIFICATION_TTL_MS,
      );

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          businessId: user.businessId ?? null,
          action: 'email_verification_sent',
          entityType: 'user',
          entityId: user.id,
          metadata: { purpose: 'email_verification' },
        },
      });

      return token;
    });

    await this.sendVerificationEmail(user.email, user.fullName, issued.rawToken);

    return {
      success: true,
      message: GENERIC_RESEND_VERIFICATION_MESSAGE,
    };
  }

  public async logoutAll(userId: string, res?: any) {
    const user = await this.getUserById(userId);
    if (this.isDemoEmail(user.email)) {
      throw new ForbiddenException('demo_read_only');
    }
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          businessId: user.businessId ?? null,
          action: 'logout_all_sessions',
          entityType: 'user',
          entityId: user.id,
          metadata: { revokedCount: revoked.count },
        },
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
