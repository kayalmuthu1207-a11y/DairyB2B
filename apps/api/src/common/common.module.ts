import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module.js';
import { AccessService } from './access.service.js';
import { ApiExceptionFilter } from './api-exception.filter.js';
import { AuthAndRolesGuard } from './auth.guard.js';
import { FileStorageService } from './file-storage.service.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [UploadsController],
  providers: [
    AccessService,
    FileStorageService,
    UploadsService,
    {
      provide: APP_GUARD,
      useClass: AuthAndRolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
  exports: [AccessService, FileStorageService, UploadsService],
})
export class CommonModule {}
