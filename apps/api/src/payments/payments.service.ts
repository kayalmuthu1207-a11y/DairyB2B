import { Injectable } from '@nestjs/common';
import { CreditStatus, Prisma } from '@prisma/client';
import { AccessService } from '../common/access.service.js';
import { isNonEmptyString, throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  async computeCreditOutstanding(
    tx: Prisma.TransactionClient | PrismaService,
    manufacturerBusinessId: string,
    retailerBusinessId: string,
  ): Promise<number> {
    const result = await tx.payment.aggregate({
      where: {
        method: 'business_credit',
        status: 'on_credit',
        order: {
          manufacturerBusinessId,
          retailerBusinessId,
          status: { notIn: ['rejected', 'cancelled'] },
        },
      },
      _sum: { amountPaise: true },
    });
    return result._sum.amountPaise ?? 0;
  }

  private async getScopedOrder(req: any, orderId: string) {
    const user = await this.accessService.requireUser(req);
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: {
          include: {
            transactions: {
              include: { actor: { select: { id: true, fullName: true, role: true } } },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
        delivery: true,
        invoice: true,
      },
    });

    if (!order) {
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    if (user.role === 'platform_admin') {
      return { user, order };
    }
    if (user.role === 'manufacturer_owner' && order.manufacturerBusinessId === user.businessId) {
      return { user, order };
    }
    if (user.role === 'manufacturer_staff' && order.manufacturerBusinessId === user.businessId) {
      const unitIds = await this.accessService.getAssignedUnitIds(user.id);
      if (order.productionUnitId && unitIds.includes(order.productionUnitId)) {
        return { user, order };
      }
      throwApiError(404, 'order_not_found', 'Order not found.');
    }
    if (user.role === 'retailer_owner' && order.retailerBusinessId === user.businessId) {
      return { user, order };
    }
    if (user.role === 'retailer_staff' && order.retailerBusinessId === user.businessId) {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      if (branchIds.includes(order.retailerBranchId)) {
        return { user, order };
      }
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    throwApiError(404, 'order_not_found', 'Order not found.');
  }

  async getOrderPayment(req: any, orderId: string) {
    const { order } = await this.getScopedOrder(req, orderId);
    if (!order.payment) {
      throwApiError(404, 'payment_not_found', 'Payment record not found.');
    }
    return {
      ...order.payment,
      dueDate: order.payment.dueDate ? order.payment.dueDate.toISOString().slice(0, 10) : null,
      simulated: true,
      notice: 'Simulated payment record for MVP demonstration. No real funds are processed.',
    };
  }

  async recordPrepaidPayment(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only the retailer or assigned branch staff can record prepaid payment.');
    }

    const payment = order.payment;
    if (!payment) {
      throwApiError(404, 'payment_not_found', 'Payment record not found.');
    }
    if (payment.method !== 'prepaid') {
      throwApiError(409, 'invalid_payment_method', 'Only prepaid orders can be recorded with this endpoint.');
    }
    if (payment.status !== 'awaiting_payment') {
      throwApiError(409, 'invalid_payment_state', `Cannot record payment from status ${payment.status}.`);
    }
    if (['rejected', 'cancelled', 'exception'].includes(order.status)) {
      throwApiError(409, 'invalid_order_state', 'Cannot record payment for a rejected, cancelled, or exception order.');
    }

    const note = input?.note ? String(input.note).trim() : 'Simulated prepaid payment recorded by retailer.';

    const updated = await this.prisma.$transaction(async (tx) => {
      const orders = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE
      `;
      if (!orders.length || ['rejected', 'cancelled', 'exception', 'cancellation_requested'].includes(orders[0].status)) {
        throwApiError(409, 'invalid_order_state', 'Cannot record payment for this order state.');
      }
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status" FROM "Payment" WHERE "id" = ${payment.id} FOR UPDATE
      `;
      if (!locked.length || locked[0].status !== 'awaiting_payment') {
        throwApiError(409, 'invalid_payment_state', 'Payment status changed concurrently and is no longer awaiting_payment.');
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'payment_recorded' },
      });

      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          type: 'record',
          amountPaise: payment.amountPaise,
          note,
          actorUserId: user.id,
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.manufacturerBusinessId, {
        type: 'payment_recorded',
        title: `Simulated payment recorded for ${order.orderNumber}`,
        body: `Retailer recorded simulated prepaid payment of ₹${(payment.amountPaise / 100).toFixed(2)}.`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.payment.findUnique({
        where: { id: payment.id },
        include: {
          transactions: {
            include: { actor: { select: { id: true, fullName: true, role: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    });

    return {
      ...updated,
      dueDate: updated?.dueDate ? updated.dueDate.toISOString().slice(0, 10) : null,
      simulated: true,
      notice: 'Simulated payment record for MVP demonstration. No real funds are processed.',
    };
  }

  async settlePayment(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only the manufacturer owner can settle POD or credit payments.');
    }

    const payment = order.payment;
    if (!payment) {
      throwApiError(404, 'payment_not_found', 'Payment record not found.');
    }
    if (['rejected', 'cancelled', 'exception'].includes(order.status)) {
      throwApiError(409, 'invalid_order_state', 'Cannot settle payment for a rejected, cancelled, or exception order.');
    }

    let expectedStatus: 'due_on_delivery' | 'on_credit';
    let nextStatus: 'settled' | 'credit_settled';
    if (payment.method === 'pay_on_delivery') {
      if (payment.status !== 'due_on_delivery') {
        throwApiError(409, 'invalid_payment_state', `Cannot settle POD payment from status ${payment.status}.`);
      }
      if (order.delivery?.status !== 'delivered') {
        throwApiError(409, 'delivery_not_delivered', 'POD payment can only be settled after delivery status is delivered.');
      }
      expectedStatus = 'due_on_delivery';
      nextStatus = 'settled';
    } else if (payment.method === 'business_credit') {
      if (payment.status !== 'on_credit') {
        throwApiError(409, 'invalid_payment_state', `Cannot settle credit payment from status ${payment.status}.`);
      }
      expectedStatus = 'on_credit';
      nextStatus = 'credit_settled';
    } else {
      throwApiError(409, 'invalid_payment_method', 'Prepaid payments cannot be settled via this endpoint.');
    }

    const note = input?.note ? String(input.note).trim() : `Simulated ${nextStatus.replace('_', ' ')} recorded.`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const orders = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE
      `;
      if (!orders.length || ['rejected', 'cancelled', 'exception', 'cancellation_requested'].includes(orders[0].status)) {
        throwApiError(409, 'invalid_order_state', 'Cannot settle payment for this order state.');
      }
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status" FROM "Payment" WHERE "id" = ${payment.id} FOR UPDATE
      `;
      if (!locked.length || locked[0].status !== expectedStatus) {
        throwApiError(409, 'invalid_payment_state', 'Payment status changed concurrently and cannot be settled twice.');
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: nextStatus },
      });

      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          type: 'settle',
          amountPaise: payment.amountPaise,
          note,
          actorUserId: user.id,
        },
      });

      return tx.payment.findUnique({
        where: { id: payment.id },
        include: {
          transactions: {
            include: { actor: { select: { id: true, fullName: true, role: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    });

    return {
      ...updated,
      dueDate: updated?.dueDate ? updated.dueDate.toISOString().slice(0, 10) : null,
      simulated: true,
      notice: 'Simulated payment record for MVP demonstration. No real funds are processed.',
    };
  }

  async getOrderInvoice(req: any, orderId: string) {
    const { order } = await this.getScopedOrder(req, orderId);
    if (!order.invoice) {
      throwApiError(404, 'invoice_not_found', 'Invoice is generated after order acceptance.');
    }
    return {
      ...order.invoice,
      taxPaise: null,
      simulated: true,
      notice: 'Simulated record. Not a GST invoice and not proof of FSSAI compliance.',
    };
  }

  async listCreditApprovals(req: any) {
    const user = await this.accessService.requireUser(req);
    const business = await this.accessService.requireBusiness(user);

    if (user.role !== 'manufacturer_owner' && user.role !== 'retailer_owner') {
      throwApiError(403, 'owner_only', 'Only business owners can view credit approvals.');
    }

    const rows = await this.prisma.creditApproval.findMany({
      where:
        user.role === 'manufacturer_owner'
          ? { manufacturerBusinessId: business.id }
          : { retailerBusinessId: business.id },
      include: {
        manufacturerBusiness: { select: { id: true, displayName: true, legalName: true } },
        retailerBusiness: { select: { id: true, displayName: true, legalName: true } },
        approvedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        outstandingPaise: await this.computeCreditOutstanding(
          this.prisma,
          row.manufacturerBusinessId,
          row.retailerBusinessId,
        ),
      })),
    );
  }

  async createCreditApproval(req: any, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can approve retailer credit.');
    }
    const manufacturer = await this.accessService.requireBusiness(user);
    if (manufacturer.status !== 'approved') {
      throwApiError(403, 'business_not_approved', 'Your manufacturer business must be approved before approving retailer credit.');
    }

    const retailerBusinessId = String(input?.retailerBusinessId ?? '').trim();
    const termsText = String(input?.termsText ?? '').trim();

    if (!retailerBusinessId || !isNonEmptyString(termsText, 3, 500)) {
      throwApiError(400, 'validation_failed', 'retailerBusinessId and termsText are required.');
    }

    const retailer = await this.prisma.business.findFirst({
      where: { id: retailerBusinessId, type: 'retailer' },
    });
    if (!retailer) {
      throwApiError(404, 'retailer_not_found', 'Retailer business not found.');
    }
    if (retailer.status !== 'approved') {
      throwApiError(409, 'retailer_not_approved', 'Credit can only be approved for approved retailer businesses.');
    }

    const creditLimitPaise =
      input?.creditLimitPaise === null || input?.creditLimitPaise === undefined
        ? null
        : Number(input.creditLimitPaise);
    if (creditLimitPaise !== null && (!Number.isInteger(creditLimitPaise) || creditLimitPaise < 0)) {
      throwApiError(400, 'validation_failed', 'creditLimitPaise must be a non-negative integer or null.');
    }

    const paymentTermDays =
      input?.paymentTermDays === null || input?.paymentTermDays === undefined
        ? null
        : Number(input.paymentTermDays);
    if (paymentTermDays !== null && (!Number.isInteger(paymentTermDays) || paymentTermDays <= 0)) {
      throwApiError(400, 'validation_failed', 'paymentTermDays must be a positive integer or null.');
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.creditApproval.upsert({
        where: {
          manufacturerBusinessId_retailerBusinessId: {
            manufacturerBusinessId: manufacturer.id,
            retailerBusinessId: retailer.id,
          },
        },
        update: {
          status: 'approved',
          termsText,
          creditLimitPaise,
          paymentTermDays,
          approvedByUserId: user.id,
        },
        create: {
          manufacturerBusinessId: manufacturer.id,
          retailerBusinessId: retailer.id,
          status: 'approved',
          termsText,
          creditLimitPaise,
          paymentTermDays,
          approvedByUserId: user.id,
        },
        include: {
          manufacturerBusiness: { select: { id: true, displayName: true } },
          retailerBusiness: { select: { id: true, displayName: true } },
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: user.id,
        businessId: manufacturer.id,
        entityType: 'credit_approval',
        entityId: saved.id,
        action: 'credit_approved',
        metadata: { retailerBusinessId: retailer.id, creditLimitPaise, paymentTermDays },
      });

      return saved;
    });

    return {
      ...row,
      outstandingPaise: await this.computeCreditOutstanding(this.prisma, manufacturer.id, retailer.id),
    };
  }

  async updateCreditApproval(req: any, approvalId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can update credit approvals.');
    }
    const manufacturer = await this.accessService.requireBusiness(user);

    const existing = await this.prisma.creditApproval.findFirst({
      where: { id: approvalId, manufacturerBusinessId: manufacturer.id },
    });
    if (!existing) {
      throwApiError(404, 'credit_approval_not_found', 'Credit approval not found.');
    }

    const nextStatus = input?.status ? (String(input.status) as CreditStatus) : existing.status;
    if (!['approved', 'revoked'].includes(nextStatus)) {
      throwApiError(400, 'validation_failed', 'status must be approved or revoked.');
    }

    const creditLimitPaise =
      input?.creditLimitPaise === undefined
        ? existing.creditLimitPaise
        : input.creditLimitPaise === null
          ? null
          : Number(input.creditLimitPaise);
    if (creditLimitPaise !== null && (!Number.isInteger(creditLimitPaise) || creditLimitPaise < 0)) {
      throwApiError(400, 'validation_failed', 'creditLimitPaise must be a non-negative integer or null.');
    }

    const paymentTermDays =
      input?.paymentTermDays === undefined
        ? existing.paymentTermDays
        : input.paymentTermDays === null
          ? null
          : Number(input.paymentTermDays);
    if (paymentTermDays !== null && (!Number.isInteger(paymentTermDays) || paymentTermDays <= 0)) {
      throwApiError(400, 'validation_failed', 'paymentTermDays must be a positive integer or null.');
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.creditApproval.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          ...(input?.termsText ? { termsText: String(input.termsText).trim() } : {}),
          creditLimitPaise,
          paymentTermDays,
        },
        include: {
          manufacturerBusiness: { select: { id: true, displayName: true } },
          retailerBusiness: { select: { id: true, displayName: true } },
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: user.id,
        businessId: manufacturer.id,
        entityType: 'credit_approval',
        entityId: existing.id,
        action: `credit_${nextStatus}`,
        metadata: { creditLimitPaise, paymentTermDays },
      });

      return updated;
    });

    return {
      ...saved,
      outstandingPaise: await this.computeCreditOutstanding(
        this.prisma,
        saved.manufacturerBusinessId,
        saved.retailerBusinessId,
      ),
    };
  }

  async getCreditBalance(req: any, approvalId: string) {
    const user = await this.accessService.requireUser(req);
    const approval = await this.prisma.creditApproval.findUnique({
      where: { id: approvalId },
    });
    if (!approval) {
      throwApiError(404, 'credit_approval_not_found', 'Credit approval not found.');
    }

    const canAccess =
      (user.role === 'manufacturer_owner' && user.businessId === approval.manufacturerBusinessId) ||
      (user.role === 'retailer_owner' && user.businessId === approval.retailerBusinessId);

    if (!canAccess) {
      throwApiError(404, 'credit_approval_not_found', 'Credit approval not found.');
    }

    const outstandingPaise = await this.computeCreditOutstanding(
      this.prisma,
      approval.manufacturerBusinessId,
      approval.retailerBusinessId,
    );

    const openCreditOrders = await this.prisma.order.findMany({
      where: {
        manufacturerBusinessId: approval.manufacturerBusinessId,
        retailerBusinessId: approval.retailerBusinessId,
        status: { notIn: ['rejected', 'cancelled'] },
        payment: {
          method: 'business_credit',
          status: 'on_credit',
        },
      },
      select: {
        id: true,
        orderNumber: true,
        totalPaise: true,
        status: true,
        createdAt: true,
        payment: { select: { dueDate: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      approvalId: approval.id,
      status: approval.status,
      creditLimitPaise: approval.creditLimitPaise,
      paymentTermDays: approval.paymentTermDays,
      outstandingPaise,
      openCreditOrders,
    };
  }
}
