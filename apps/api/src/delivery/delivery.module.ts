import { Module } from '@nestjs/common';
import { DeliveryController } from './delivery.controller.js';
import { DeliveryProviderRegistry } from './delivery.provider.js';
import { DeliveryService } from './delivery.service.js';

@Module({
  controllers: [DeliveryController],
  providers: [DeliveryProviderRegistry, DeliveryService],
  exports: [DeliveryProviderRegistry, DeliveryService],
})
export class DeliveryModule {}
