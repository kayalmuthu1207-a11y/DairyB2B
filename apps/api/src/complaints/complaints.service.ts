import { Injectable } from '@nestjs/common';
import { ComplaintStatus, ComplaintType, Prisma } from '@prisma/client';
import { AccessService } from '../common/access.service';
import { isNonEmptyString, throwApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ComplaintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  async listComplaints(req: any) {
    const user = await this.accessService.requireUser(req);
    const where: Prisma.ComplaintWhereInput = {};

    if (user.role === 'platform_admin') {
      // all
    } else if (user.role === 'manufacturer_owner') {
      where.order = { manufacturerBusinessId: user.businessId ?? '' };
    } else if (user.role === 'manufacturer_staff') {
      const unitIds = await this.accessService.getAssignedUnitIds(user.id);
      where.order = {
        manufacturerBusinessId: user.businessId ?? '',
        productionUnitId: { in: unitIds },
      };
    } else if (user.role === 'retailer_owner') {
      where.order = { retailerBusinessId: user.businessId ?? '' };
    } else if (user.role === 'retailer_staff') {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      where.order = {
        retailerBusinessId: user.businessId ?? '',
        retailerBranchId: { in: branchIds },
      };
    }

    return this.prisma.complaint.findMany({
      where,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            manufacturerBusiness: { select: { id: true, displayName: true } },
            retailerBusiness: { select: { id: true, displayName: true } },
            retailerBranch: { select: { id: true, name: true } },
          },
        },
        reportedBy: { select: { id: true, fullName: true, email: true } },
        resolvedBy: { select: { id: true, fullName: true, email: true } },
        evidence: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createComplaint(req: any, orderId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only retailer owners or assigned branch staff can file complaints.');
    }

    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.retailerBusinessId !== user.businessId) {
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    if (user.role === 'retailer_staff') {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      if (!branchIds.includes(order.retailerBranchId)) {
        throwApiError(404, 'order_not_found', 'Order not found.');
      }
    }

    if (!['dispatched', 'completed', 'exception'].includes(order.status)) {
      throwApiError(
        409,
        'invalid_order_state',
        'Complaints can only be submitted for dispatched, completed, or exception orders.',
      );
    }

    const type = String(input?.type ?? '') as ComplaintType;
    if (!['damaged', 'missing', 'expired'].includes(type)) {
      throwApiError(400, 'validation_failed', 'type must be damaged, missing, or expired.');
    }

    const description = String(input?.description ?? '').trim();
    if (!isNonEmptyString(description, 5, 1000)) {
      throwApiError(400, 'validation_failed', 'description (5-1000 characters) is required.');
    }

    return this.prisma.$transaction(async (tx) => {
      const complaint = await tx.complaint.create({
        data: {
          orderId: order.id,
          reportedByUserId: user.id,
          type,
          description,
          status: 'open',
        },
        include: {
          reportedBy: { select: { id: true, fullName: true } },
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.manufacturerBusinessId, {
        type: 'complaint_submitted',
        title: `Complaint reported on ${order.orderNumber}`,
        body: `${type.toUpperCase()}: ${description}`,
        entityType: 'complaint',
        entityId: complaint.id,
      });

      return complaint;
    });
  }

  async updateComplaint(req: any, complaintId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'platform_admin') {
      throwApiError(403, 'forbidden', 'Only the manufacturer owner or platform admin can update complaints.');
    }

    const complaint = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { order: true },
    });
    if (!complaint) {
      throwApiError(404, 'complaint_not_found', 'Complaint not found.');
    }

    if (user.role === 'manufacturer_owner' && complaint.order.manufacturerBusinessId !== user.businessId) {
      throwApiError(404, 'complaint_not_found', 'Complaint not found.');
    }

    const status = String(input?.status ?? '') as ComplaintStatus;
    if (!['open', 'in_review', 'resolved'].includes(status)) {
      throwApiError(400, 'validation_failed', 'status must be open, in_review, or resolved.');
    }

    const resolutionNote = input?.resolutionNote ? String(input.resolutionNote).trim() : null;
    if (status === 'resolved' && !isNonEmptyString(resolutionNote, 3, 1000)) {
      throwApiError(400, 'validation_failed', 'resolutionNote is required when resolving a complaint.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.complaint.update({
        where: { id: complaint.id },
        data: {
          status,
          resolutionNote: resolutionNote ?? complaint.resolutionNote,
          resolvedByUserId: status === 'resolved' ? user.id : complaint.resolvedByUserId,
        },
        include: {
          order: { select: { id: true, orderNumber: true } },
          reportedBy: { select: { id: true, fullName: true } },
          resolvedBy: { select: { id: true, fullName: true } },
        },
      });

      await this.accessService.notifyBusinessOwners(tx, complaint.order.retailerBusinessId, {
        type: 'complaint_updated',
        title: `Complaint ${status.replace('_', ' ')} on ${complaint.order.orderNumber}`,
        body: resolutionNote ?? `Complaint status updated to ${status}.`,
        entityType: 'complaint',
        entityId: complaint.id,
      });

      return updated;
    });
  }
}
