import type { Response } from 'express';
import { basename, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { throwApiError } from './errors.js';

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface UploadedBinaryInput {
  file?: { originalname: string; mimetype: string; buffer: Buffer };
  body?: { fileName?: unknown; contentType?: unknown; base64Content?: unknown };
  defaultBaseName: string;
}

export interface ValidatedUpload {
  fileName: string;
  mimeType: string;
  extension: 'pdf' | 'jpg' | 'png' | 'webp';
  buffer: Buffer;
}

export function sanitizeUploadFileName(rawName: string | undefined | null, fallback: string): string {
  const base = basename(String(rawName ?? '').trim());
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\x00-\x1f\x7f"\\/;<>:*?|]+/g, '_').replace(/^\.+/, '').trim();
  const safe = cleaned || fallback;
  return safe.slice(0, 200);
}

function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return buffer.byteLength >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return buffer.byteLength >= sig.length && sig.every((byte, idx) => buffer[idx] === byte);
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.byteLength >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function extensionForMime(mimeType: string): 'pdf' | 'jpg' | 'png' | 'webp' {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export function validateAndDecodeUpload(input: UploadedBinaryInput): ValidatedUpload {
  let fileName: string;
  let mimeType: string;
  let buffer: Buffer;

  if (input.file) {
    fileName = sanitizeUploadFileName(input.file.originalname, input.defaultBaseName);
    mimeType = String(input.file.mimetype ?? '').trim().toLowerCase();
    buffer = input.file.buffer;
  } else if (input.body?.fileName && input.body?.contentType && input.body?.base64Content) {
    fileName = sanitizeUploadFileName(String(input.body.fileName), input.defaultBaseName);
    mimeType = String(input.body.contentType).trim().toLowerCase();
    const compactBase64 = String(input.body.base64Content).replace(/\s+/g, '');
    if (
      !compactBase64 ||
      compactBase64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(compactBase64)
    ) {
      throwApiError(400, 'validation_failed', 'base64Content is not valid base64 data.');
    }
    buffer = Buffer.from(compactBase64, 'base64');
  } else {
    throwApiError(400, 'validation_failed', 'A PDF, JPEG, PNG, or WebP file is required.');
  }

  if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType)) {
    throwApiError(400, 'invalid_file_type', 'Only PDF, JPEG, PNG, and WebP files are allowed.');
  }

  if (!buffer || buffer.byteLength < 1 || buffer.byteLength > MAX_UPLOAD_BYTES) {
    throwApiError(400, 'invalid_file_size', 'File must be between 1 byte and 5 MB.');
  }

  if (!matchesMagicBytes(buffer, mimeType)) {
    throwApiError(400, 'invalid_file_type', 'File contents do not match the declared file type.');
  }

  return {
    fileName,
    mimeType,
    extension: extensionForMime(mimeType),
    buffer,
  };
}

export function resolveContainedUploadPath(uploadDir: string, storageKey: string): string {
  const rootDir = resolve(uploadDir);
  const safeKey = basename(storageKey);
  const resolved = resolve(rootDir, safeKey);
  if (!resolved.startsWith(rootDir + sep)) {
    throwApiError(400, 'invalid_file_path', 'Invalid stored file path.');
  }
  return resolved;
}

export function applySecureDownloadHeaders(
  res: Response,
  options: { fileName: string; mimeType: string; fallbackName: string },
) {
  const safeName = sanitizeUploadFileName(options.fileName, options.fallbackName);
  const mime = ALLOWED_UPLOAD_MIME_TYPES.has(options.mimeType)
    ? options.mimeType
    : 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
}

// Stream without a Content-Length so large private files are not sent as a buffered response.
export function streamPrivateFile(res: Response, data: Buffer) {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < data.length; offset += 64 * 1024) {
    chunks.push(data.subarray(offset, offset + 64 * 1024));
  }
  Readable.from(chunks).pipe(res);
}
