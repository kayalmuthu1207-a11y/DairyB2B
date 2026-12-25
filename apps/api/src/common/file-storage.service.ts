import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveContainedUploadPath } from './upload.security.js';

@Injectable()
export class FileStorageService {
  constructor(private readonly prisma: PrismaService) {}

  async put(tx: Prisma.TransactionClient, key: string, data: Buffer) {
    await tx.storedFile.create({ data: { key, data } });
  }

  async remove(tx: Prisma.TransactionClient, key: string) {
    await tx.storedFile.deleteMany({ where: { key } });
  }

  async get(key: string, legacyDirectory: 'compliance' | 'complaints'): Promise<Buffer | null> {
    const file = await this.prisma.storedFile.findUnique({ where: { key } });
    if (file) return Buffer.from(file.data);
    // Existing installations may still have files written by the original local storage.
    const directory = resolve(process.cwd(), 'uploads', legacyDirectory);
    return readFile(resolveContainedUploadPath(directory, key)).catch(() => null);
  }
}
