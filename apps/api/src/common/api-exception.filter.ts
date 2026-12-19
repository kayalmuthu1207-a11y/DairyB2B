import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

const STATUS_CODE_MAP: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  422: 'unprocessable_entity',
  429: 'too_many_requests',
};

interface StandardizedErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  error: {
    code: string;
    message: string;
    details: Array<Record<string, unknown>>;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function deriveCode(status: number, message: string): string {
  const trimmed = message.trim();
  if (/^[a-z0-9_]+$/.test(trimmed)) {
    return trimmed;
  }
  return STATUS_CODE_MAP[status] ?? 'request_failed';
}

function formatStandardError(
  statusCode: number,
  code: string,
  message: string,
  details: Array<Record<string, unknown>> = [],
): StandardizedErrorResponse {
  return {
    statusCode,
    code,
    message,
    error: {
      code,
      message,
      details,
    },
  };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();

      if (typeof raw === 'string') {
        const code = deriveCode(status, raw);
        response.status(status).json(formatStandardError(status, code, raw));
        return;
      }

      if (isRecord(raw)) {
        if (isRecord(raw.error) && typeof raw.error.code === 'string' && typeof raw.error.message === 'string') {
          const details = Array.isArray(raw.error.details)
            ? (raw.error.details as Array<Record<string, unknown>>)
            : [];
          response.status(status).json(
            formatStandardError(status, raw.error.code, raw.error.message, details),
          );
          return;
        }

        if (Array.isArray(raw.message)) {
          const messages = raw.message.filter((item): item is string => typeof item === 'string');
          const combined = messages.length > 0 ? messages.join(' ') : 'Validation failed.';
          const details = messages.map((msg) => ({ message: msg }));
          response.status(status).json(
            formatStandardError(status, 'validation_failed', combined, details),
          );
          return;
        }

        if (typeof raw.message === 'string') {
          const code = typeof raw.code === 'string' ? raw.code : deriveCode(status, raw.message);
          response.status(status).json(formatStandardError(status, code, raw.message));
          return;
        }
      }

      const fallbackMessage = 'Request could not be completed.';
      response.status(status).json(
        formatStandardError(status, STATUS_CODE_MAP[status] ?? 'request_failed', fallbackMessage),
      );
      return;
    }

    if (isRecord(exception) && exception.name === 'MulterError') {
      const multerCode = typeof exception.code === 'string' ? exception.code : '';
      if (multerCode === 'LIMIT_FILE_SIZE') {
        response.status(HttpStatus.PAYLOAD_TOO_LARGE).json(
          formatStandardError(
            HttpStatus.PAYLOAD_TOO_LARGE,
            'invalid_file_size',
            'Uploaded file exceeds the 5 MB size limit.',
          ),
        );
        return;
      }
      response.status(HttpStatus.BAD_REQUEST).json(
        formatStandardError(
          HttpStatus.BAD_REQUEST,
          'invalid_upload',
          'File upload could not be processed.',
        ),
      );
      return;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        response.status(HttpStatus.CONFLICT).json(
          formatStandardError(
            HttpStatus.CONFLICT,
            'unique_constraint_violation',
            'A record with the provided unique value already exists.',
          ),
        );
        return;
      }
      if (exception.code === 'P2025') {
        response.status(HttpStatus.NOT_FOUND).json(
          formatStandardError(
            HttpStatus.NOT_FOUND,
            'record_not_found',
            'The requested record could not be found.',
          ),
        );
        return;
      }
      if (exception.code === 'P2003') {
        response.status(HttpStatus.BAD_REQUEST).json(
          formatStandardError(
            HttpStatus.BAD_REQUEST,
            'invalid_reference',
            'One or more referenced records do not exist.',
          ),
        );
        return;
      }
    }

    this.logger.error(
      `Unhandled error on ${request?.method ?? 'UNKNOWN'} ${request?.url ?? ''}: ${
        exception instanceof Error ? exception.message : 'Unknown error'
      }`,
      exception instanceof Error ? exception.stack : undefined,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(
      formatStandardError(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'internal_server_error',
        'An unexpected internal error occurred.',
      ),
    );
  }
}
