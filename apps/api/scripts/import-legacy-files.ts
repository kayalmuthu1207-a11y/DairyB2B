import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { resolveContainedUploadPath, validateAndDecodeUpload } from '../src/common/upload.security.js';

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');
const root = resolve(process.env.LEGACY_UPLOAD_DIR || 'uploads');

async function main() {
  const compliance = await prisma.complianceRecord.findMany({
    where: { documentStorageKey: { not: null } },
    select: { documentStorageKey: true, documentFileName: true, documentMimeType: true },
  });
  const evidence = await prisma.complaintEvidence.findMany({ select: { storageKey: true, fileName: true, contentType: true } });
  const files = [
    ...compliance.map((r) => ({ key: r.documentStorageKey!, name: r.documentFileName, mime: r.documentMimeType, dir: 'compliance' })),
    ...evidence.map((r) => ({ key: r.storageKey, name: r.fileName, mime: r.contentType, dir: 'complaints' })),
  ];
  let ready = 0;
  let missing = 0;
  for (const file of files) {
    if (await prisma.storedFile.findUnique({ where: { key: file.key }, select: { key: true } })) continue;
    try {
      const buffer = await readFile(resolveContainedUploadPath(resolve(root, file.dir), file.key));
      const validated = validateAndDecodeUpload({
        file: { originalname: file.name || file.key, mimetype: file.mime || '', buffer }, defaultBaseName: 'legacy',
      });
      if (apply) await prisma.storedFile.upsert({ where: { key: file.key }, create: { key: file.key, data: validated.buffer }, update: {} });
      ready++;
    } catch {
      missing++;
    }
  }
  console.log(`${apply ? 'Imported' : 'Ready to import'}: ${ready}. Missing or invalid: ${missing}.`);
  if (missing) process.exitCode = 1;
}

main().catch(() => { console.error('Legacy file import failed.'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
