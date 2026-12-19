import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

export function throwApiError(
  status: 400 | 401 | 403 | 404 | 409,
  code: string,
  message: string,
  details: Array<Record<string, unknown>> = [],
): never {
  const payload = {
    statusCode: status,
    code,
    message,
    error: {
      code,
      message,
      details,
    },
  };

  if (status === 400) throw new BadRequestException(payload);
  if (status === 401) throw new UnauthorizedException(payload);
  if (status === 403) throw new ForbiddenException(payload);
  if (status === 404) throw new NotFoundException(payload);
  throw new ConflictException(payload);
}

export function isNonEmptyString(value: unknown, min = 1, max = 500): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max;
}
