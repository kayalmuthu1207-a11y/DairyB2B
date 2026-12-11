import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { PaymentsService } from './payments.service';

@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('orders/:id/payment')
  async getOrderPayment(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getOrderPayment(req, id);
  }

  @Post('orders/:id/payment/record')
  async recordPrepaidPayment(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.paymentsService.recordPrepaidPayment(req, id, body);
  }

  @Post('orders/:id/payment/settle')
  async settlePayment(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.paymentsService.settlePayment(req, id, body);
  }

  @Get('orders/:id/invoice')
  async getOrderInvoice(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getOrderInvoice(req, id);
  }

  @Get('credit-approvals')
  async listCreditApprovals(@Req() req: Request) {
    return this.paymentsService.listCreditApprovals(req);
  }

  @Post('credit-approvals')
  async createCreditApproval(@Req() req: Request, @Body() body: any) {
    return this.paymentsService.createCreditApproval(req, body);
  }

  @Patch('credit-approvals/:id')
  async updateCreditApproval(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.paymentsService.updateCreditApproval(req, id, body);
  }

  @Get('credit-approvals/:id/balance')
  async getCreditBalance(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getCreditBalance(req, id);
  }
}
