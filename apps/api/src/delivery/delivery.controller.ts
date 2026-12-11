import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { DeliveryService } from './delivery.service';

@Controller()
export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService) {}

  @Get('delivery/providers')
  async listProviders(@Req() req: Request) {
    return this.deliveryService.listProviders(req);
  }

  @Get('orders/:id/delivery')
  async getOrderDelivery(@Req() req: Request, @Param('id') id: string) {
    return this.deliveryService.getOrderDelivery(req, id);
  }

  @Post('orders/:id/delivery/events')
  async recordDeliveryEvent(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.deliveryService.recordDeliveryEvent(req, id, body);
  }
}
