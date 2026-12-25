import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { AuthRateLimitStore } from './auth-rate-limit.store.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [AuthService, AuthRateLimitGuard, AuthRateLimitStore],
  exports: [AuthService],
})
export class AuthModule {}
