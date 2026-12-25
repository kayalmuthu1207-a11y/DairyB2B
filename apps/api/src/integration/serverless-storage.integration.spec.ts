import { randomUUID, createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthRateLimitStore } from '../auth/auth-rate-limit.store.js';
import { FileStorageService } from '../common/file-storage.service.js';
import { UploadsService, UPLOAD_PART_BYTES } from '../common/uploads.service.js';
import { validateAndDecodeUpload } from '../common/upload.security.js';
import { assertIsolatedQaDatabase, createQaPrismaService, getApplicationRowCounts } from './test-db.helper.js';

describe('PostgreSQL serverless storage and rate limits', () => {
  const prisma = createQaPrismaService();
  const uploads = new UploadsService(prisma);
  const storage = new FileStorageService(prisma);
  const rate = new AuthRateLimitStore(prisma);
  const owner = randomUUID();
  const key = `test-${owner}.pdf`;
  const rateKey = `test-${owner}`;

  beforeAll(async () => {
    await prisma.$connect();
    await assertIsolatedQaDatabase(prisma);
    expect(await getApplicationRowCounts(prisma)).toEqual({});
  });
  afterAll(async () => {
    await prisma.uploadSession.deleteMany({ where: { userId: owner } });
    await prisma.storedFile.deleteMany({ where: { key } });
    await prisma.authRateBucket.deleteMany({ where: { key: createHash('sha256').update(rateKey).digest('hex') } });
    await prisma.$disconnect();
  });

  it('assembles a 5 MB private upload and consumes it atomically', async () => {
    const data = Buffer.alloc(5 * 1024 * 1024, 42);
    data.write('%PDF-');
    const session = await uploads.create(owner, { fileName: 'test.pdf', mimeType: 'application/pdf', byteSize: data.length });
    for (let offset = 0, index = 0; offset < data.length; offset += UPLOAD_PART_BYTES, index++) {
      await uploads.putPart(owner, session.id, index, data.subarray(offset, offset + UPLOAD_PART_BYTES).toString('base64'));
    }
    await expect(uploads.resolve('another-user', undefined, { uploadId: session.id })).rejects.toMatchObject({ status: 404 });
    const resolved = await uploads.resolve(owner, undefined, { uploadId: session.id });
    const validated = validateAndDecodeUpload({ file: resolved.file, defaultBaseName: 'test' });
    await prisma.$transaction(async (tx) => {
      await uploads.consume(tx, owner, resolved.sessionId);
      await storage.put(tx, key, validated.buffer);
    });
    expect(await storage.get(key, 'compliance')).toEqual(data);
    await expect(uploads.resolve(owner, undefined, { uploadId: session.id })).rejects.toMatchObject({ status: 404 });
  });

  it('increments shared counters atomically across concurrent consumers', async () => {
    const buckets = await Promise.all(Array.from({ length: 8 }, () => rate.consume(rateKey, 60_000, 10)));
    expect(buckets.map((bucket) => bucket.count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
