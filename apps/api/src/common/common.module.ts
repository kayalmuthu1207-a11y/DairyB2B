import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccessService } from './access.service';

@Global()
@Module({
  imports: [AuthModule],
  providers: [AccessService],
  exports: [AccessService],
})
export class CommonModule {}
