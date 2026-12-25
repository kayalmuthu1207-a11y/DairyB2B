import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import {
  CreateCreditApprovalDto,
  PaymentNoteDto,
  UpdateCreditApprovalDto,
} from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('orders/:id/payment')
  async getOrderPayment(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getOrderPayment(req, id);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('orders/:id/payment/record')
  async recordPrepaidPayment(@Req() req: Request, @Param('id') id: string, @Body() body: PaymentNoteDto) {
    return this.paymentsService.recordPrepaidPayment(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Post('orders/:id/payment/settle')
  async settlePayment(@Req() req: Request, @Param('id') id: string, @Body() body: PaymentNoteDto) {
    return this.paymentsService.settlePayment(req, id, body);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('orders/:id/invoice')
  async getOrderInvoice(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getOrderInvoice(req, id);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Get('credit-approvals')
  async listCreditApprovals(@Req() req: Request) {
    return this.paymentsService.listCreditApprovals(req);
  }

  @Roles('manufacturer_owner')
  @Post('credit-approvals')
  async createCreditApproval(@Req() req: Request, @Body() body: CreateCreditApprovalDto) {
    return this.paymentsService.createCreditApproval(req, body);
  }

  @Roles('manufacturer_owner')
  @Patch('credit-approvals/:id')
  async updateCreditApproval(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateCreditApprovalDto,
  ) {
    return this.paymentsService.updateCreditApproval(req, id, body);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Get('credit-approvals/:id/balance')
  async getCreditBalance(@Req() req: Request, @Param('id') id: string) {
    return this.paymentsService.getCreditBalance(req, id);
  }
}
