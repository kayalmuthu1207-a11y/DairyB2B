import { Body, Controller, Delete, Get, Headers, Param, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { OrdersService } from './orders.service';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('cart')
  async getCart(@Req() req: Request) {
    return this.ordersService.getCart(req);
  }

  @Put('cart')
  async replaceCart(@Req() req: Request, @Body() body: any) {
    return this.ordersService.replaceCart(req, body);
  }

  @Delete('cart')
  async clearCart(@Req() req: Request) {
    return this.ordersService.clearCart(req);
  }

  @Post('cart/quote')
  async quoteCart(@Req() req: Request, @Body() body: any) {
    return this.ordersService.quoteCart(req, body);
  }

  @Post('orders')
  async createOrder(
    @Req() req: Request,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: any,
  ) {
    return this.ordersService.createOrder(req, idempotencyKey, body);
  }

  @Get('orders')
  async listOrders(
    @Req() req: Request,
    @Query('status') status?: string,
    @Query('branchId') branchId?: string,
    @Query('productionUnitId') productionUnitId?: string,
    @Query('manufacturerBusinessId') manufacturerBusinessId?: string,
  ) {
    return this.ordersService.listOrders(req, {
      status,
      branchId,
      productionUnitId,
      manufacturerBusinessId,
    });
  }

  @Get('orders/:id')
  async getOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.getOrderById(req, id);
  }

  @Post('orders/:id/accept')
  async acceptOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.acceptOrder(req, id);
  }

  @Post('orders/:id/reject')
  async rejectOrder(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.rejectOrder(req, id, body);
  }

  @Post('orders/:id/allocate')
  async allocateOrder(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.allocateOrder(req, id, body);
  }

  @Post('orders/:id/processing')
  async startProcessing(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.startProcessing(req, id);
  }

  @Post('orders/:id/dispatch')
  async dispatchOrder(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.dispatchOrder(req, id, body);
  }

  @Post('orders/:id/complete')
  async completeOrder(@Req() req: Request, @Param('id') id: string) {
    return this.ordersService.completeOrder(req, id);
  }

  @Post('orders/:id/exception')
  async recordException(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.recordException(req, id, body);
  }

  @Post('orders/:id/cancel')
  async cancelOrder(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.cancelOrder(req, id, body);
  }

  @Post('orders/:id/cancellation-requests')
  async requestCancellation(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.requestCancellation(req, id, body);
  }

  @Post('orders/:id/cancellation-decisions')
  async decideCancellation(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.ordersService.decideCancellation(req, id, body);
  }
}
