import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { AccessService } from './access.service';
import { ApiExceptionFilter } from './api-exception.filter';
import { AuthAndRolesGuard } from './auth.guard';
import { FileStorageService } from './file-storage.service';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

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
