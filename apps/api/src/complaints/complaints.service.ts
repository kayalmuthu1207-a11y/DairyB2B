import { Injectable } from '@nestjs/common';
import { ComplaintStatus, ComplaintType, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { AccessService } from '../common/access.service';
import { isNonEmptyString, throwApiError } from '../common/errors';
import { resolveContainedUploadPath, validateAndDecodeUpload } from '../common/upload.security';
import { PrismaService } from '../prisma/prisma.service';

const COMPLAINT_UPLOAD_DIR = resolve(process.cwd(), 'uploads', 'complaints');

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
          evidence: true,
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

  async attachEvidence(
    req: any,
    complaintId: string,
    file?: { originalname: string; mimetype: string; buffer: Buffer },
    body?: any,
  ) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only retailer owners or assigned branch staff can upload complaint evidence.');
    }

    const complaint = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { order: true },
    });
    if (!complaint || complaint.order.retailerBusinessId !== user.businessId) {
      throwApiError(404, 'complaint_not_found', 'Complaint not found.');
    }

    if (user.role === 'retailer_staff') {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      if (!branchIds.includes(complaint.order.retailerBranchId)) {
        throwApiError(404, 'complaint_not_found', 'Complaint not found.');
      }
    }

    if (complaint.status === 'resolved') {
      throwApiError(409, 'invalid_complaint_state', 'Cannot attach evidence to a resolved complaint.');
    }

    const validated = validateAndDecodeUpload({
      file,
      body,
      defaultBaseName: 'complaint-evidence',
    });

    await mkdir(COMPLAINT_UPLOAD_DIR, { recursive: true });
    const storageKey = `${complaint.id}-${randomUUID()}.${validated.extension}`;
    const targetPath = resolveContainedUploadPath(COMPLAINT_UPLOAD_DIR, storageKey);
    await writeFile(targetPath, validated.buffer);

    return this.prisma.$transaction(async (tx) => {
      const evidence = await tx.complaintEvidence.create({
        data: {
          complaintId: complaint.id,
          fileName: validated.fileName,
          contentType: validated.mimeType,
          storageKey,
          byteSize: validated.buffer.byteLength,
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: user.id,
        businessId: complaint.order.retailerBusinessId,
        entityType: 'complaint',
        entityId: complaint.id,
        action: 'complaint_evidence_uploaded',
        metadata: {
          evidenceId: evidence.id,
          fileName: validated.fileName,
          contentType: validated.mimeType,
          byteSize: validated.buffer.byteLength,
        },
      });

      return evidence;
    });
  }

  async getEvidenceFile(req: any, evidenceId: string) {
    const user = await this.accessService.requireUser(req);
    const evidence = await this.prisma.complaintEvidence.findUnique({
      where: { id: evidenceId },
      include: {
        complaint: {
          include: { order: true },
        },
      },
    });
    if (!evidence) {
      throwApiError(404, 'complaint_evidence_not_found', 'Complaint evidence not found.');
    }

    const order = evidence.complaint.order;
    let canRead = false;
    if (user.role === 'platform_admin') {
      canRead = true;
    } else if (user.role === 'manufacturer_owner' && order.manufacturerBusinessId === user.businessId) {
      canRead = true;
    } else if (user.role === 'manufacturer_staff' && order.manufacturerBusinessId === user.businessId) {
      const unitIds = await this.accessService.getAssignedUnitIds(user.id);
      canRead = Boolean(order.productionUnitId && unitIds.includes(order.productionUnitId));
    } else if (user.role === 'retailer_owner' && order.retailerBusinessId === user.businessId) {
      canRead = true;
    } else if (user.role === 'retailer_staff' && order.retailerBusinessId === user.businessId) {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      canRead = branchIds.includes(order.retailerBranchId);
    }

    if (!canRead) {
      throwApiError(404, 'complaint_evidence_not_found', 'Complaint evidence not found.');
    }

    const filePath = resolveContainedUploadPath(COMPLAINT_UPLOAD_DIR, evidence.storageKey);
    const content = await readFile(filePath).catch(() => null);
    if (!content) {
      throwApiError(404, 'complaint_evidence_not_found', 'Evidence file could not be located on disk.');
    }

    return {
      buffer: content,
      fileName: evidence.fileName || 'complaint-evidence',
      contentType: evidence.contentType || 'application/octet-stream',
    };
  }
}
