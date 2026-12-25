import { Injectable } from '@nestjs/common';
import { Business, Prisma, User } from '@prisma/client';
import { AuthService } from '../auth/auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { throwApiError } from './errors.js';

@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  isDemoUser(user: Pick<User, 'email' | 'role'>): boolean {
    if (user.role === 'platform_admin') {
      return false;
    }
    return Boolean(this.authService.isDemoEmail?.(user.email));
  }

  getDiscoveryManufacturerScope(user: Pick<User, 'email' | 'role'>): Prisma.BusinessWhereInput {
    const demoCfg = this.authService.getConfiguredDemoEmails?.();
    const demoMfgEmail = demoCfg?.enabled ? demoCfg.manufacturerEmail : '';

    if (this.isDemoUser(user)) {
      return demoMfgEmail
        ? { users: { some: { email: demoMfgEmail } } }
        : { id: '__demo_unavailable__' };
    }

    return demoMfgEmail ? { users: { none: { email: demoMfgEmail } } } : {};
  }

  async requireUser(req: any, allowPasswordChangePending = false): Promise<User> {
    const cachedUser = req?.__authUser as User | undefined;
    const user = cachedUser ?? (await this.authService.getUserFromRequest(req));
    if (req && !cachedUser) {
      req.__authUser = user;
    }
    if (!allowPasswordChangePending && user.mustChangePassword) {
      throwApiError(403, 'password_change_required', 'You must change your temporary password before continuing.');
    }
    return user;
  }

  async requireBusiness(user: User): Promise<Business> {
    if (!user.businessId) {
      throwApiError(403, 'business_required', 'A business profile is required before accessing this resource.');
    }
    const business = await this.prisma.business.findUnique({
      where: { id: user.businessId },
    });
    if (!business) {
      throwApiError(404, 'business_not_found', 'Business not found.');
    }
    return business;
  }

  async getAssignedUnitIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.staffAssignment.findMany({
      where: { userId, productionUnitId: { not: null } },
      select: { productionUnitId: true },
    });
    return rows.flatMap((row) => (row.productionUnitId ? [row.productionUnitId] : []));
  }

  async getAssignedBranchIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.staffAssignment.findMany({
      where: { userId, retailerBranchId: { not: null } },
      select: { retailerBranchId: true },
    });
    return rows.flatMap((row) => (row.retailerBranchId ? [row.retailerBranchId] : []));
  }

  async assertManufacturerUnitAccess(user: User, unitId: string) {
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const unit = await this.prisma.productionUnit.findUnique({
      where: { id: unitId },
      include: { address: true },
    });
    if (!unit || unit.businessId !== user.businessId) {
      throwApiError(404, 'production_unit_not_found', 'Production unit not found.');
    }
    if (user.role === 'manufacturer_staff') {
      const assigned = await this.getAssignedUnitIds(user.id);
      if (!assigned.includes(unit.id)) {
        throwApiError(404, 'production_unit_not_found', 'Production unit not found.');
      }
    }
    return unit;
  }

  async assertRetailerBranchAccess(user: User, branchId: string) {
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'wrong_business_type', 'Retailer access required.');
    }
    const branch = await this.prisma.retailerBranch.findUnique({
      where: { id: branchId },
      include: { address: true },
    });
    if (!branch || branch.businessId !== user.businessId) {
      throwApiError(404, 'retailer_branch_not_found', 'Retailer branch not found.');
    }
    if (user.role === 'retailer_staff') {
      const assigned = await this.getAssignedBranchIds(user.id);
      if (!assigned.includes(branch.id)) {
        throwApiError(404, 'retailer_branch_not_found', 'Retailer branch not found.');
      }
    }
    return branch;
  }

  async writeAuditLog(
    tx: Prisma.TransactionClient | PrismaService,
    input: {
      actorUserId?: string | null;
      businessId?: string | null;
      entityType: string;
      entityId: string;
      action: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    return tx.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        businessId: input.businessId ?? null,
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async createNotification(
    tx: Prisma.TransactionClient | PrismaService,
    input: {
      userId: string;
      type: string;
      title: string;
      body: string;
      entityType?: string;
      entityId?: string;
    },
  ) {
    return tx.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        emailStatus: 'skipped',
      },
    });
  }

  async notifyBusinessOwners(
    tx: Prisma.TransactionClient | PrismaService,
    businessId: string,
    input: {
      type: string;
      title: string;
      body: string;
      entityType?: string;
      entityId?: string;
    },
  ) {
    const owners = await tx.user.findMany({
      where: {
        businessId,
        role: { in: ['manufacturer_owner', 'retailer_owner'] },
        status: 'active',
      },
      select: { id: true },
    });

    for (const owner of owners) {
      await this.createNotification(tx, {
        userId: owner.id,
        ...input,
      });
    }
  }
}
