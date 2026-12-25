import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { throwApiError } from './errors.js';
import { ALLOWED_UPLOAD_MIME_TYPES, MAX_UPLOAD_BYTES, sanitizeUploadFileName } from './upload.security.js';

export const UPLOAD_PART_BYTES = 512 * 1024;
const SESSION_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class UploadsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: { fileName: string; mimeType: string; byteSize: number }) {
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(input.mimeType) || !Number.isInteger(input.byteSize) ||
        input.byteSize < 1 || input.byteSize > MAX_UPLOAD_BYTES) {
      throwApiError(400, 'invalid_file_size', 'Invalid file type or size.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
      await tx.uploadSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      if (await tx.uploadSession.count({ where: { userId } }) >= 5) {
        throwApiError(429, 'too_many_uploads', 'Too many pending uploads. Try again later.');
      }
      const session = await tx.uploadSession.create({ data: {
        userId, fileName: sanitizeUploadFileName(input.fileName, 'upload'), mimeType: input.mimeType,
        byteSize: input.byteSize, expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      } });
      return { id: session.id, partBytes: UPLOAD_PART_BYTES };
    });
  }

  async putPart(userId: string, id: string, index: number, base64: string) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= Math.ceil(MAX_UPLOAD_BYTES / UPLOAD_PART_BYTES) ||
        typeof base64 !== 'string' || base64.length > Math.ceil(UPLOAD_PART_BYTES / 3) * 4 ||
        base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throwApiError(400, 'invalid_upload_part', 'Invalid upload part.');
    }
    const data = Buffer.from(base64, 'base64');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "UploadSession" WHERE "id" = ${id} FOR UPDATE`;
      const session = await tx.uploadSession.findFirst({ where: { id, userId, expiresAt: { gt: new Date() } } });
      if (!session) throwApiError(404, 'upload_not_found', 'Upload session not found.');
      const expected = Math.min(UPLOAD_PART_BYTES, session.byteSize - index * UPLOAD_PART_BYTES);
      if (expected <= 0 || data.length !== expected) throwApiError(400, 'invalid_upload_part', 'Incorrect part size.');
      const existing = await tx.uploadPart.findUnique({ where: { sessionId_index: { sessionId: id, index } } });
      if (existing && !Buffer.from(existing.data).equals(data)) {
        throwApiError(409, 'upload_part_conflict', 'An upload part already exists with different content.');
      }
      if (!existing) await tx.uploadPart.create({ data: { sessionId: id, index, data } });
      return { received: true };
    });
  }

  async resolve(userId: string, file: { originalname: string; mimetype: string; buffer: Buffer } | undefined, body: any) {
    if (!body?.uploadId) return { file, body, sessionId: undefined };
    const session = await this.prisma.uploadSession.findFirst({
      where: { id: body.uploadId, userId, expiresAt: { gt: new Date() } },
      include: { parts: { orderBy: { index: 'asc' } } },
    });
    if (!session) throwApiError(404, 'upload_not_found', 'Upload session not found.');
    const count = Math.ceil(session.byteSize / UPLOAD_PART_BYTES);
    if (session.parts.length !== count || session.parts.some((part, index) => part.index !== index)) {
      throwApiError(409, 'upload_incomplete', 'Upload is incomplete.');
    }
    const buffer = Buffer.concat(session.parts.map((part) => Buffer.from(part.data)));
    if (buffer.length !== session.byteSize) throwApiError(409, 'upload_incomplete', 'Upload size does not match.');
    return { file: { originalname: session.fileName, mimetype: session.mimeType, buffer }, body: undefined, sessionId: session.id };
  }

  async consume(tx: Prisma.TransactionClient, userId: string, sessionId?: string) {
    if (!sessionId) return;
    const result = await tx.uploadSession.deleteMany({ where: { id: sessionId, userId, expiresAt: { gt: new Date() } } });
    if (!result.count) throwApiError(409, 'upload_not_found', 'Upload session was already used or expired.');
  }
}
