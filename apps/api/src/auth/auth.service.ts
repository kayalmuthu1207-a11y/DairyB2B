import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import jwt, { JwtPayload } from 'jsonwebtoken';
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

  private signAccessToken(user: { id: string; email: string; role: UserRole; businessId: string | null; status: UserStatus }) {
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

  private signRefreshToken(user: { id: string; email: string; role: UserRole }) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        type: 'refresh',
      },
      this.getRefreshSecret(),
      { expiresIn: '7d' },
    );
  }

  private async setRefreshCookie(res: any, token: string) {
    res.cookie('dairylink_refresh', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  private async hashRefreshToken(token: string) {
    return argon2.hash(token);
  }

  public serializeUser(user: any) {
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
    const authHeader = req.headers?.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      throw new UnauthorizedException('missing_token');
    }

    let payload: JwtPayload & { sub?: string };
    try {
      payload = jwt.verify(token, this.getAccessSecret()) as JwtPayload & { sub?: string };
    } catch {
      throw new UnauthorizedException('invalid_token');
    }
    if (!payload.sub) {
      throw new UnauthorizedException('invalid_token');
    }

    const user = await this.getUserById(payload.sub);
    if (user.status === 'disabled') {
      throw new UnauthorizedException('invalid_credentials');
    }

    return user;
  }

  public async register(input: any, res: any): Promise<AuthSession> {
    const email = String(input?.email ?? '').trim().toLowerCase();
    const password = String(input?.password ?? '');
    const role = String(input?.role ?? '');

    if (!email || !password || !input?.fullName) {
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
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: String(input.fullName),
        phone: input.phone ? String(input.phone) : null,
        role: role as any,
        businessId: null,
        mustChangePassword: false,
        status: 'active',
      },
    });

    const accessToken = this.signAccessToken(user);
    const refreshToken = this.signRefreshToken(user);
    const refreshHash = await this.hashRefreshToken(refreshToken);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await this.setRefreshCookie(res, refreshToken);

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
    const refreshToken = this.signRefreshToken(user);
    const refreshHash = await this.hashRefreshToken(refreshToken);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await this.setRefreshCookie(res, refreshToken);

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

    let payload: JwtPayload & { sub?: string };
    try {
      payload = jwt.verify(refreshToken, this.getRefreshSecret()) as JwtPayload & { sub?: string };
    } catch {
      throw new UnauthorizedException('invalid_refresh_token');
    }

    const user = await this.getUserById(payload.sub ?? '');
    if (user.status === 'disabled') {
      throw new UnauthorizedException('invalid_credentials');
    }

    const activeTokens = await this.prisma.refreshToken.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    });

    let matchingToken: any = null;
    for (const tokenRow of activeTokens) {
      if (await argon2.verify(tokenRow.tokenHash, refreshToken)) {
        matchingToken = tokenRow;
        break;
      }
    }

    if (!matchingToken) {
      throw new UnauthorizedException('invalid_refresh_token');
    }

    const newRefreshToken = this.signRefreshToken(user);
    const newHash = await this.hashRefreshToken(newRefreshToken);
    const newRow = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: newHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        replacedById: matchingToken.id,
      },
    });

    await this.prisma.refreshToken.update({
      where: { id: matchingToken.id },
      data: {
        revokedAt: new Date(),
        replacedById: newRow.id,
      },
    });

    await this.setRefreshCookie(res, newRefreshToken);

    return {
      user: this.serializeUser(user),
      accessToken: this.signAccessToken(user),
    };
  }

  public async logout(req: any, res: any) {
    const refreshToken = this.getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      res.clearCookie('dairylink_refresh');
      return;
    }

    try {
      const payload = jwt.verify(refreshToken, this.getRefreshSecret()) as JwtPayload & { sub?: string };
      const userId = payload.sub;
      if (userId) {
        const activeTokens = await this.prisma.refreshToken.findMany({
          where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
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

    res.clearCookie('dairylink_refresh');
  }

  public async changePassword(userId: string, input: any) {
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
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });

    return { success: true };
  }

  private getRefreshTokenFromRequest(req: any) {
    const cookieHeader = req.headers?.cookie ?? '';
    const match = cookieHeader
      .split(';')
      .map((item: string) => item.trim())
      .find((item: string) => item.startsWith('dairylink_refresh='));

    if (!match) {
      return null;
    }

    return decodeURIComponent(match.split('=')[1] ?? '');
  }
}
