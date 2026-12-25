import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { PrismaService } from './prisma/prisma.service.js';

@Injectable()
export class AppService implements OnModuleInit {
  private readonly logger = new Logger(AppService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    await this.ensureSeedAdmin();
  }

  private async ensureSeedAdmin() {
    const email = this.config.get<string>('INITIAL_ADMIN_EMAIL');
    const password = this.config.get<string>('INITIAL_ADMIN_PASSWORD');

    if (!email || !password) {
      this.logger.warn('Initial admin bootstrap is skipped because INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are not set.');
      return;
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });

    if (existing) {
      return;
    }

    const passwordHash = await argon2.hash(password);
    const result = await this.prisma.user.createMany({
      skipDuplicates: true,
      data: [{
        email: email.trim().toLowerCase(),
        passwordHash,
        fullName: 'Platform Administrator',
        role: 'platform_admin',
        businessId: null,
        mustChangePassword: false,
        status: 'active',
      }],
    });

    if (result.count) this.logger.log('Initialized the platform administrator.');
  }

  async getHealthStatus() {
    try {
      await this.prisma.$queryRaw`SELECT 1 as ok`;

      return {
        status: 'ok',
        service: 'dairylink-api',
        database: 'connected',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error('Database health check failed', error instanceof Error ? error.stack : undefined);

      return {
        status: 'degraded',
        service: 'dairylink-api',
        database: 'unavailable',
        timestamp: new Date().toISOString(),
      };
    }
  }
}
