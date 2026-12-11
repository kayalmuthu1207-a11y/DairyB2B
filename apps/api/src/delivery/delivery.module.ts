import { Module } from '@nestjs/common';
import { DeliveryController } from './delivery.controller';
import { DeliveryProviderRegistry } from './delivery.provider';
import { DeliveryService } from './delivery.service';

@Module({
  controllers: [DeliveryController],
  providers: [DeliveryProviderRegistry, DeliveryService],
  exports: [DeliveryProviderRegistry, DeliveryService],
})
export class DeliveryModule {}
