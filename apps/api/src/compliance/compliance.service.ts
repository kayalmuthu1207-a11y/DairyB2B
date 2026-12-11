import { Injectable } from '@nestjs/common';
import { ComplianceStatus, FssaiLicenceType } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { AccessService } from '../common/access.service';
import { isNonEmptyString, throwApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const COMPLIANCE_UPLOAD_DIR = resolve(process.cwd(), 'uploads', 'compliance');

function parseDateOnly(value: unknown, field: string): Date {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throwApiError(400, 'validation_failed', `${field} must be a YYYY-MM-DD date.`);
  }
  const parsed = new Date(`${value.trim()}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throwApiError(400, 'validation_failed', `${field} is not a valid date.`);
  }
  return parsed;
}

function getEffectiveStatus(record: { status: ComplianceStatus; expiryDate: Date }): ComplianceStatus {
  const today = new Date();
  const todayUtcDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (record.status === 'verified' && record.expiryDate < todayUtcDate) {
    return 'expired';
  }
  return record.status;
}

@Injectable()
export class ComplianceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  private serializeRecord(record: any) {
    const effectiveStatus = getEffectiveStatus(record);
    return {
      ...record,
      status: effectiveStatus,
      validFrom: record.validFrom instanceof Date ? record.validFrom.toISOString().slice(0, 10) : record.validFrom,
      expiryDate: record.expiryDate instanceof Date ? record.expiryDate.toISOString().slice(0, 10) : record.expiryDate,
      governmentRegistryVerified: false,
      verificationMethod: 'manual_admin_review',
    };
  }

  async listBusinessCompliance(req: any) {
    const user = await this.accessService.requireUser(req);
    const business = await this.accessService.requireBusiness(user);

    const records = await this.prisma.complianceRecord.findMany({
      where: { businessId: business.id },
      include: {
        submittedBy: { select: { id: true, fullName: true, email: true } },
        reviewedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return records.map((record) => this.serializeRecord(record));
  }

  async createComplianceRecord(req: any, input: any) {
    const user = await this.accessService.requireUser(req);
    const business = await this.accessService.requireBusiness(user);

    if (user.role !== 'manufacturer_owner' && user.role !== 'retailer_owner') {
      throwApiError(403, 'owner_only', 'Only a business owner can submit compliance records.');
    }

    const fssaiNumber = String(input?.fssaiNumber ?? '').trim();
    if (!isNonEmptyString(fssaiNumber, 6, 32)) {
      throwApiError(400, 'validation_failed', 'FSSAI licence number must be 6 to 32 characters.');
    }

    const licenceType = String(input?.licenceType ?? '') as FssaiLicenceType;
    if (!['basic_registration', 'state_licence', 'central_licence'].includes(licenceType)) {
      throwApiError(400, 'validation_failed', 'licenceType must be basic_registration, state_licence, or central_licence.');
    }

    const validFrom = parseDateOnly(input?.validFrom, 'validFrom');
    const expiryDate = parseDateOnly(input?.expiryDate, 'expiryDate');
    if (expiryDate <= validFrom) {
      throwApiError(400, 'validation_failed', 'expiryDate must be after validFrom.');
    }

    const gstin = input?.gstin ? String(input.gstin).trim() : null;
    if (gstin && gstin.length > 20) {
      throwApiError(400, 'validation_failed', 'GSTIN must be at most 20 characters.');
    }

    const documentReference = input?.documentReference ? String(input.documentReference).trim() : null;
    if (documentReference && documentReference.length > 300) {
      throwApiError(400, 'validation_failed', 'Document reference must be at most 300 characters.');
    }

    // Never auto-verify when a number is entered. Always starts in pending.
    const record = await this.prisma.$transaction(async (tx) => {
      const created = await tx.complianceRecord.create({
        data: {
          businessId: business.id,
          fssaiNumber,
          licenceType,
          validFrom,
          expiryDate,
          gstin,
          documentReference,
          status: 'pending',
          submittedByUserId: user.id,
        },
        include: {
          submittedBy: { select: { id: true, fullName: true, email: true } },
          reviewedBy: { select: { id: true, fullName: true, email: true } },
        },
      });

      await tx.business.update({
        where: { id: business.id },
        data: {
          fssaiNumber,
          ...(gstin !== null ? { gstin } : {}),
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: user.id,
        businessId: business.id,
        entityType: 'compliance_record',
        entityId: created.id,
        action: 'compliance_submitted',
        metadata: { fssaiNumber, licenceType, status: 'pending' },
      });

      return created;
    });

    return this.serializeRecord(record);
  }

  async attachDocument(
    req: any,
    recordId: string,
    file?: { originalname: string; mimetype: string; buffer: Buffer },
    body?: any,
  ) {
    const user = await this.accessService.requireUser(req);
    const business = await this.accessService.requireBusiness(user);

    if (user.role !== 'manufacturer_owner' && user.role !== 'retailer_owner') {
      throwApiError(403, 'owner_only', 'Only a business owner can upload compliance documents.');
    }

    const existing = await this.prisma.complianceRecord.findFirst({
      where: { id: recordId, businessId: business.id },
    });
    if (!existing) {
      throwApiError(404, 'compliance_record_not_found', 'Compliance record not found.');
    }

    let documentFileName: string;
    let documentMimeType: string;
    let buffer: Buffer;

    if (file) {
      documentFileName = file.originalname;
      documentMimeType = file.mimetype;
      buffer = file.buffer;
    } else if (body?.fileName && body?.contentType && body?.base64Content) {
      documentFileName = String(body.fileName).trim();
      documentMimeType = String(body.contentType).trim();
      buffer = Buffer.from(String(body.base64Content), 'base64');
    } else {
      throwApiError(400, 'validation_failed', 'A PDF, JPEG, PNG, or WebP document file is required.');
    }

    if (!ALLOWED_MIME_TYPES.has(documentMimeType)) {
      throwApiError(400, 'invalid_file_type', 'Only PDF, JPEG, PNG, and WebP files are allowed.');
    }

    if (buffer.byteLength < 1 || buffer.byteLength > MAX_DOCUMENT_BYTES) {
      throwApiError(400, 'invalid_file_size', 'Document must be between 1 byte and 5 MB.');
    }

    await mkdir(COMPLIANCE_UPLOAD_DIR, { recursive: true });
    const safeExt = documentMimeType === 'application/pdf'
      ? 'pdf'
      : documentMimeType === 'image/png'
        ? 'png'
        : documentMimeType === 'image/webp'
          ? 'webp'
          : 'jpg';
    const storageKey = `${existing.id}-${randomUUID()}.${safeExt}`;
    await writeFile(join(COMPLIANCE_UPLOAD_DIR, storageKey), buffer);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.complianceRecord.update({
        where: { id: existing.id },
        data: {
          documentFileName,
          documentMimeType,
          documentStorageKey: storageKey,
          documentByteSize: buffer.byteLength,
          // Reset to pending if re-uploaded after rejection
          status: existing.status === 'rejected' ? 'pending' : existing.status,
        },
        include: {
          submittedBy: { select: { id: true, fullName: true, email: true } },
          reviewedBy: { select: { id: true, fullName: true, email: true } },
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: user.id,
        businessId: business.id,
        entityType: 'compliance_record',
        entityId: existing.id,
        action: 'compliance_document_uploaded',
        metadata: { documentFileName, documentMimeType, byteSize: buffer.byteLength },
      });

      return saved;
    });

    return this.serializeRecord(updated);
  }

  async getDocumentFile(req: any, recordId: string) {
    const user = await this.accessService.requireUser(req);
    const record = await this.prisma.complianceRecord.findUnique({
      where: { id: recordId },
    });
    if (!record || !record.documentStorageKey) {
      throwApiError(404, 'compliance_document_not_found', 'Compliance document not found.');
    }

    if (user.role !== 'platform_admin' && record.businessId !== user.businessId) {
      throwApiError(404, 'compliance_document_not_found', 'Compliance document not found.');
    }

    const filePath = join(COMPLIANCE_UPLOAD_DIR, record.documentStorageKey);
    const content = await readFile(filePath).catch(() => null);
    if (!content) {
      throwApiError(404, 'compliance_document_not_found', 'Document file could not be located on disk.');
    }

    return {
      buffer: content,
      fileName: record.documentFileName ?? 'compliance-document',
      mimeType: record.documentMimeType ?? 'application/octet-stream',
    };
  }

  async adminListCompliance(req: any, status?: string, businessId?: string) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'platform_admin') {
      throwApiError(403, 'admin_only', 'Platform administrator access required.');
    }

    const records = await this.prisma.complianceRecord.findMany({
      where: {
        ...(businessId ? { businessId } : {}),
        ...(status && status !== 'expired' ? { status: status as ComplianceStatus } : {}),
      },
      include: {
        business: {
          select: {
            id: true,
            displayName: true,
            legalName: true,
            type: true,
            status: true,
            gstin: true,
          },
        },
        submittedBy: { select: { id: true, fullName: true, email: true } },
        reviewedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const serialized = records.map((record) => this.serializeRecord(record));
    if (status === 'expired') {
      return serialized.filter((record) => record.status === 'expired');
    }
    return serialized;
  }

  async adminReviewCompliance(req: any, recordId: string, input: any) {
    const admin = await this.accessService.requireUser(req);
    if (admin.role !== 'platform_admin') {
      throwApiError(403, 'admin_only', 'Only platform administrators can review compliance records.');
    }

    const nextStatus = String(input?.status ?? '') as ComplianceStatus;
    if (!['verified', 'rejected', 'expired'].includes(nextStatus)) {
      throwApiError(400, 'validation_failed', 'status must be verified, rejected, or expired.');
    }

    const reviewNotes = String(input?.reviewNotes ?? '').trim();
    if (!isNonEmptyString(reviewNotes, 3, 1000)) {
      throwApiError(400, 'validation_failed', 'reviewNotes (3-1000 characters) is required when reviewing compliance.');
    }

    const existing = await this.prisma.complianceRecord.findUnique({
      where: { id: recordId },
      include: { business: true },
    });
    if (!existing) {
      throwApiError(404, 'compliance_record_not_found', 'Compliance record not found.');
    }

    const today = new Date();
    const todayUtcDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    if (nextStatus === 'verified' && existing.expiryDate < todayUtcDate) {
      throwApiError(409, 'compliance_expired', 'Cannot verify an FSSAI record whose expiry date has already passed.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.complianceRecord.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          reviewNotes,
          reviewedByUserId: admin.id,
          reviewedAt: new Date(),
        },
        include: {
          business: {
            select: {
              id: true,
              displayName: true,
              legalName: true,
              type: true,
              status: true,
            },
          },
          submittedBy: { select: { id: true, fullName: true, email: true } },
          reviewedBy: { select: { id: true, fullName: true, email: true } },
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: admin.id,
        businessId: existing.businessId,
        entityType: 'compliance_record',
        entityId: existing.id,
        action: `compliance_${nextStatus}`,
        metadata: { fssaiNumber: existing.fssaiNumber, reviewNotes },
      });

      await this.accessService.notifyBusinessOwners(tx, existing.businessId, {
        type: 'compliance_reviewed',
        title: `Compliance record marked ${nextStatus}`,
        body: `Your FSSAI record (${existing.fssaiNumber}) was reviewed: ${reviewNotes}`,
        entityType: 'compliance_record',
        entityId: existing.id,
      });

      return saved;
    });

    return this.serializeRecord(updated);
  }
}
