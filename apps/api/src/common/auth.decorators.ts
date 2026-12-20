import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@prisma/client';

export const IS_PUBLIC_KEY = 'isPublic';
export const ALLOW_PASSWORD_CHANGE_PENDING_KEY = 'allowPasswordChangePending';
export const ROLES_KEY = 'requiredRoles';

/** Marks a route as accessible without a bearer access token. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Allows authenticated users with mustChangePassword=true to access the route. */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING_KEY, true);

/** Restricts route access to users having one of the listed roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
