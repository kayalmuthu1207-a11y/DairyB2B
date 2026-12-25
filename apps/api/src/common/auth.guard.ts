import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import { AccessService } from './access.service.js';
import {
  ALLOW_PASSWORD_CHANGE_PENDING_KEY,
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from './auth.decorators.js';
import { throwApiError } from './errors.js';

/** Enforces authentication, pending password change blocks, and declarative role checks. */
@Injectable()
export class AuthAndRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessService: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const allowPasswordChangePending =
      this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_PENDING_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const request = context.switchToHttp().getRequest();
    const user = await this.accessService.requireUser(request, allowPasswordChangePending);

    if (this.accessService.isDemoUser?.(user)) {
      const method = String(request?.method ?? 'GET').toUpperCase();
      const isReadMethod = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
      if (!isReadMethod) {
        throwApiError(
          403,
          'demo_read_only',
          'Demo preview accounts are read-only and cannot modify records, files, staff, or passwords.',
        );
      }
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0) {
      const isAdminOnly = requiredRoles.every((role) => role === 'platform_admin');
      if (this.accessService.isDemoUser?.(user) && (isAdminOnly || user.role === 'platform_admin')) {
        throwApiError(403, 'forbidden', 'Demo preview accounts cannot access platform administration.');
      }
      if (!requiredRoles.includes(user.role)) {
        throwApiError(403, 'forbidden', 'You do not have permission to perform this action.');
      }
    }

    return true;
  }
}
