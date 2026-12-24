import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthRateLimitStore } from './auth-rate-limit.store';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [AuthService, AuthRateLimitGuard, AuthRateLimitStore],
  exports: [AuthService],
})
export class AuthModule {}
