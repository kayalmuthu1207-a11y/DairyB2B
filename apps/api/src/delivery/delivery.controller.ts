import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import { RecordDeliveryEventDto } from './delivery.dto.js';
import { DeliveryService } from './delivery.service.js';

@Controller()
export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService) {}

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('delivery/providers')
  async listProviders(@Req() req: Request) {
    return this.deliveryService.listProviders(req);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('orders/:id/delivery')
  async getOrderDelivery(@Req() req: Request, @Param('id') id: string) {
    return this.deliveryService.getOrderDelivery(req, id);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Post('orders/:id/delivery/events')
  async recordDeliveryEvent(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: RecordDeliveryEventDto,
  ) {
    return this.deliveryService.recordDeliveryEvent(req, id, body);
  }
}
