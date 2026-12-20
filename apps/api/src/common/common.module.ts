import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { AccessService } from './access.service';
import { ApiExceptionFilter } from './api-exception.filter';
import { AuthAndRolesGuard } from './auth.guard';

@Global()
@Module({
  imports: [AuthModule],
  providers: [
    AccessService,
    {
      provide: APP_GUARD,
      useClass: AuthAndRolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
  exports: [AccessService],
})
export class CommonModule {}
