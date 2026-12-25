import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { AccessService } from '../common/access.service.js';
import { throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  businessId: true,
  mustChangePassword: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly accessService: AccessService,
  ) {}

  async requireAdmin(req: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'platform_admin') {
      throw new ForbiddenException('admin_only');
    }
    return user;
  }

  async listBusinesses(req: any, status?: string, type?: string) {
    await this.requireAdmin(req);

    return this.prisma.business.findMany({
      where: {
        ...(status ? { status: status as any } : {}),
        ...(type ? { type: type as any } : {}),
      },
      include: {
        registeredAddress: true,
        complianceRecords: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        createdBy: {
          select: { id: true, fullName: true, email: true },
        },
        reviewedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBusiness(req: any, businessId: string) {
    await this.requireAdmin(req);

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: {
        registeredAddress: true,
        complianceRecords: {
          orderBy: { createdAt: 'desc' },
        },
        productionUnits: true,
        retailerBranches: true,
        users: {
          select: SAFE_USER_SELECT,
          orderBy: { createdAt: 'asc' },
        },
        createdBy: {
          select: { id: true, fullName: true, email: true },
        },
        reviewedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    if (!business) {
      throw new NotFoundException('business_not_found');
    }

    return business;
  }

  async updateBusinessStatus(req: any, businessId: string, status: 'approved' | 'rejected' | 'suspended', reviewNote?: string) {
    const admin = await this.requireAdmin(req);

    const business = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!business) {
      throw new NotFoundException('business_not_found');
    }

    const trimmedNote = reviewNote?.trim();
    if ((status === 'rejected' || status === 'suspended') && (!trimmedNote || trimmedNote.length < 3)) {
      throw new BadRequestException('reviewNote (at least 3 characters) is required when rejecting or suspending a business.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.business.update({
        where: { id: businessId },
        data: {
          status,
          reviewNote: trimmedNote ?? business.reviewNote ?? null,
          reviewedByUserId: admin.id,
          reviewedAt: new Date(),
        },
        include: {
          registeredAddress: true,
          complianceRecords: { orderBy: { createdAt: 'desc' } },
        },
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: admin.id,
        businessId: business.id,
        entityType: 'business',
        entityId: business.id,
        action: `business_${status}`,
        metadata: { previousStatus: business.status, reviewNote: trimmedNote ?? null },
      });

      await this.accessService.notifyBusinessOwners(tx, business.id, {
        type: 'business_reviewed',
        title: `Business status updated to ${status}`,
        body: trimmedNote ?? `Your business status is now ${status}.`,
        entityType: 'business',
        entityId: business.id,
      });

      return updated;
    });
  }

  async listUsers(req: any, filters: { role?: string; status?: string; businessId?: string }) {
    await this.requireAdmin(req);
    return this.prisma.user.findMany({
      where: {
        ...(filters.role ? { role: filters.role as any } : {}),
        ...(filters.status ? { status: filters.status as any } : {}),
        ...(filters.businessId ? { businessId: filters.businessId } : {}),
      },
      select: {
        ...SAFE_USER_SELECT,
        business: { select: { id: true, displayName: true, type: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async disableUser(req: any, userId: string) {
    const admin = await this.requireAdmin(req);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: SAFE_USER_SELECT });
    if (!user) {
      throw new NotFoundException('user_not_found');
    }

    if (user.role === 'platform_admin') {
      throw new ForbiddenException('admin_cannot_disable');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      const updated = await tx.user.update({
        where: { id: userId },
        data: { status: 'disabled' },
        select: SAFE_USER_SELECT,
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: admin.id,
        businessId: user.businessId,
        entityType: 'user',
        entityId: user.id,
        action: 'user_disabled',
        metadata: { email: user.email },
      });

      return updated;
    });
  }

  async enableUser(req: any, userId: string) {
    const admin = await this.requireAdmin(req);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: SAFE_USER_SELECT });
    if (!user) {
      throw new NotFoundException('user_not_found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: { status: 'active' },
        select: SAFE_USER_SELECT,
      });

      await this.accessService.writeAuditLog(tx, {
        actorUserId: admin.id,
        businessId: user.businessId,
        entityType: 'user',
        entityId: user.id,
        action: 'user_enabled',
        metadata: { email: user.email },
      });

      return updated;
    });
  }

  async getActivity(req: any) {
    await this.requireAdmin(req);

    const [businesses, compliances, orders, openComplaints, auditLogs] = await Promise.all([
      this.prisma.business.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.complianceRecord.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.complaint.count({
        where: { status: { in: ['open', 'in_review'] } },
      }),
      this.prisma.auditLog.findMany({
        include: {
          actor: { select: { id: true, fullName: true, email: true, role: true } },
          business: { select: { id: true, displayName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const businessesByStatus: Record<string, number> = {};
    for (const row of businesses) businessesByStatus[row.status] = row._count._all;

    const complianceByStatus: Record<string, number> = {};
    for (const row of compliances) complianceByStatus[row.status] = row._count._all;

    const ordersByStatus: Record<string, number> = {};
    for (const row of orders) ordersByStatus[row.status] = row._count._all;

    return {
      businessesByStatus,
      complianceByStatus,
      ordersByStatus,
      openComplaints,
      recentAuditLogs: auditLogs,
    };
  }

  async listCategories(req: any) {
    await this.requireAdmin(req);
    return this.prisma.productCategory.findMany({
      include: {
        _count: { select: { products: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(req: any, input: any) {
    await this.requireAdmin(req);
    const name = String(input?.name ?? '').trim();
    const slug = String(input?.slug ?? '').trim().toLowerCase();

    if (!name || !slug) {
      throw new BadRequestException('name and slug are required');
    }

    if (input?.tracksExpiry && !input?.tracksBatches) {
      throw new BadRequestException('tracksExpiry requires tracksBatches');
    }

    const existing = await this.prisma.productCategory.findFirst({
      where: { OR: [{ name }, { slug }] },
    });

    if (existing) {
      throw new ConflictException('category_exists');
    }

    return this.prisma.productCategory.create({
      data: {
        name,
        slug,
        tracksBatches: Boolean(input?.tracksBatches),
        tracksExpiry: Boolean(input?.tracksExpiry),
      },
    });
  }

  async updateCategory(req: any, categoryId: string, input: any) {
    await this.requireAdmin(req);

    const category = await this.prisma.productCategory.findUnique({ where: { id: categoryId } });
    if (!category) {
      throw new NotFoundException('category_not_found');
    }

    const nextTracksBatches =
      input?.tracksBatches !== undefined ? Boolean(input.tracksBatches) : category.tracksBatches;
    const nextTracksExpiry =
      input?.tracksExpiry !== undefined ? Boolean(input.tracksExpiry) : category.tracksExpiry;

    if (nextTracksExpiry && !nextTracksBatches) {
      throw new BadRequestException('tracksExpiry requires tracksBatches');
    }

    // Check existing batches satisfy the new tracking flags
    const existingBatches = await this.prisma.inventoryBatch.findMany({
      where: {
        variant: {
          product: { categoryId: category.id },
        },
      },
      select: { lotCode: true, expiryDate: true },
    });

    if (nextTracksBatches && existingBatches.some((b) => !b.lotCode)) {
      throwApiError(
        409,
        'category_stock_shape_conflict',
        'Existing stock rows without lotCode conflict with enabling batch tracking.',
      );
    }
    if (nextTracksExpiry && existingBatches.some((b) => !b.expiryDate)) {
      throwApiError(
        409,
        'category_stock_shape_conflict',
        'Existing stock rows without expiryDate conflict with enabling expiry tracking.',
      );
    }
    if (!nextTracksBatches && existingBatches.some((b) => Boolean(b.lotCode))) {
      throwApiError(
        409,
        'category_stock_shape_conflict',
        'Existing stock rows with lotCode conflict with disabling batch tracking.',
      );
    }

    return this.prisma.productCategory.update({
      where: { id: categoryId },
      data: {
        name: input?.name ? String(input.name).trim() : undefined,
        slug: input?.slug ? String(input.slug).trim().toLowerCase() : undefined,
        tracksBatches: nextTracksBatches,
        tracksExpiry: nextTracksExpiry,
      },
    });
  }
}
