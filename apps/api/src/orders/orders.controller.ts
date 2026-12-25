import { Body, Controller, Delete, Get, Headers, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import {
  AllocateOrderDto,
  DecideCancellationDto,
  DispatchOrderDto,
  ListOrdersQueryDto,
  OptionalOrderReasonDto,
  OrderReasonDto,
  QuoteOrCreateOrderDto,
  ReplaceCartDto,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Roles('retailer_owner', 'retailer_staff')
  @Get('cart')
  async getCart(@Req() req: Request) {
    return this.ordersService.getCart(req);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Put('cart')
  async replaceCart(@Req() req: Request, @Body() body: ReplaceCartDto) {
    return this.ordersService.replaceCart(req, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Delete('cart')
  async clearCart(@Req() req: Request) {
    return this.ordersService.clearCart(req);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('cart/quote')
  async quoteCart(@Req() req: Request, @Body() body: QuoteOrCreateOrderDto) {
    return this.ordersService.quoteCart(req, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('orders')
  async createOrder(
    @Req() req: Request,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: QuoteOrCreateOrderDto,
  ) {
    return this.ordersService.createOrder(req, idempotencyKey, body);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('orders')
  async listOrders(@Req() req: Request, @Query() query: ListOrdersQueryDto) {
    return this.ordersService.listOrders(req, query);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('orders/:id')
  async getOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.getOrderById(req, id);
  }

  @Roles('manufacturer_owner')
  @Post('orders/:id/accept')
  async acceptOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.acceptOrder(req, id);
  }

  @Roles('manufacturer_owner')
  @Post('orders/:id/reject')
  async rejectOrder(@Req() req: Request, @Param('id') id: string, @Body() body: OrderReasonDto) {
    return this.ordersService.rejectOrder(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Post('orders/:id/allocate')
  async allocateOrder(@Req() req: Request, @Param('id') id: string, @Body() body: AllocateOrderDto) {
    return this.ordersService.allocateOrder(req, id, body);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Post('orders/:id/processing')
  async startProcessing(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.startProcessing(req, id);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Post('orders/:id/dispatch')
  async dispatchOrder(@Req() req: Request, @Param('id') id: string, @Body() body: DispatchOrderDto) {
    return this.ordersService.dispatchOrder(req, id, body);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Post('orders/:id/complete')
  async completeOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.completeOrder(req, id);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Post('orders/:id/exception')
  async recordException(@Req() req: Request, @Param('id') id: string, @Body() body: OrderReasonDto) {
    return this.ordersService.recordException(req, id, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('orders/:id/cancel')
  async cancelOrder(@Req() req: Request, @Param('id') id: string, @Body() body: OptionalOrderReasonDto) {
    return this.ordersService.cancelOrder(req, id, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('orders/:id/cancellation-requests')
  async requestCancellation(@Req() req: Request, @Param('id') id: string, @Body() body: OrderReasonDto) {
    return this.ordersService.requestCancellation(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Post('orders/:id/cancellation-decisions')
  async decideCancellation(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: DecideCancellationDto,
  ) {
    return this.ordersService.decideCancellation(req, id, body);
  }
}
