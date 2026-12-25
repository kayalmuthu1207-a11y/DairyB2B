import { BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  applySecureDownloadHeaders,
  MAX_UPLOAD_BYTES,
  resolveContainedUploadPath,
  sanitizeUploadFileName,
  validateAndDecodeUpload,
} from './upload.security.js';

const validPdfBuffer = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii');
const validPngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const validJpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const validWebpBuffer = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);

describe('Upload Security & Path Traversal Protection', () => {
  it('accepts valid PDF, PNG, JPEG, and WebP magic bytes from multipart or base64 input', () => {
    const pdf = validateAndDecodeUpload({
      file: { originalname: 'fssai-cert.pdf', mimetype: 'application/pdf', buffer: validPdfBuffer },
      defaultBaseName: 'compliance-document',
    });
    expect(pdf.extension).toBe('pdf');
    expect(pdf.fileName).toBe('fssai-cert.pdf');

    const png = validateAndDecodeUpload({
      file: { originalname: 'photo.png', mimetype: 'image/png', buffer: validPngBuffer },
      defaultBaseName: 'evidence',
    });
    expect(png.extension).toBe('png');

    const jpeg = validateAndDecodeUpload({
      file: { originalname: 'photo.jpg', mimetype: 'image/jpeg', buffer: validJpegBuffer },
      defaultBaseName: 'evidence',
    });
    expect(jpeg.extension).toBe('jpg');

    const webp = validateAndDecodeUpload({
      body: {
        fileName: 'evidence.webp',
        contentType: 'image/webp',
        base64Content: validWebpBuffer.toString('base64'),
      },
      defaultBaseName: 'evidence',
    });
    expect(webp.extension).toBe('webp');
  });

  it('rejects unsupported MIME types, spoofed magic bytes, and invalid base64 payloads', () => {
    expect(() =>
      validateAndDecodeUpload({
        file: { originalname: 'payload.html', mimetype: 'text/html', buffer: Buffer.from('<script>1</script>') },
        defaultBaseName: 'evidence',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndDecodeUpload({
        file: { originalname: 'fake.pdf', mimetype: 'application/pdf', buffer: validPngBuffer },
        defaultBaseName: 'evidence',
      }),
    ).toThrow(/do not match the declared file type/i);

    expect(() =>
      validateAndDecodeUpload({
        body: { fileName: 'bad.png', contentType: 'image/png', base64Content: 'not-valid-base64!!!' },
        defaultBaseName: 'evidence',
      }),
    ).toThrow(/not valid base64/i);
  });

  it('rejects empty files and files exceeding MAX_UPLOAD_BYTES (5 MB)', () => {
    expect(() =>
      validateAndDecodeUpload({
        file: { originalname: 'empty.pdf', mimetype: 'application/pdf', buffer: Buffer.alloc(0) },
        defaultBaseName: 'compliance-document',
      }),
    ).toThrow(/between 1 byte and 5 MB/i);

    const oversized = Buffer.concat([validPdfBuffer, Buffer.alloc(MAX_UPLOAD_BYTES)]);
    expect(() =>
      validateAndDecodeUpload({
        file: { originalname: 'huge.pdf', mimetype: 'application/pdf', buffer: oversized },
        defaultBaseName: 'compliance-document',
      }),
    ).toThrow(/between 1 byte and 5 MB/i);
  });

  it('sanitizes filenames, prevents directory traversal escapes, and sets safe download headers', () => {
    expect(sanitizeUploadFileName('../../secret<script>.pdf', 'fallback.pdf')).toBe('secret_script_.pdf');
    expect(sanitizeUploadFileName('...hidden', 'fallback')).toBe('hidden');

    const rootDir = resolve(process.cwd(), 'uploads', 'compliance');
    const safeResolved = resolveContainedUploadPath(rootDir, '../../nested/safe-id.pdf');
    expect(safeResolved).toBe(resolve(rootDir, 'safe-id.pdf'));

    expect(() => resolveContainedUploadPath(rootDir, '..')).toThrow(/Invalid stored file path/i);

    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: vi.fn((k: string, v: string) => {
        headers[k] = v;
      }),
    } as unknown as Response;

    applySecureDownloadHeaders(mockRes, {
      fileName: '../evil.pdf',
      mimeType: 'text/html',
      fallbackName: 'doc.pdf',
    });
    expect(headers['Content-Type']).toBe('application/octet-stream');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Cache-Control']).toBe('private, no-store');
    expect(headers['Content-Security-Policy']).toBe("default-src 'none'; sandbox");
    expect(headers['Content-Disposition']).toContain('filename="evil.pdf"');
  });
});
