import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service.js';
import { throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  async listNotifications(req: any) {
    const user = await this.accessService.requireUser(req);
    return this.prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
  }

  async markRead(req: any, id: string) {
    const user = await this.accessService.requireUser(req);
    const row = await this.prisma.notification.findFirst({
      where: { id, userId: user.id },
    });
    if (!row) {
      throwApiError(404, 'notification_not_found', 'Notification not found.');
    }
    return this.prisma.notification.update({
      where: { id: row.id },
      data: { readAt: row.readAt ?? new Date() },
    });
  }

  async getUnreadCount(req: any) {
    const user = await this.accessService.requireUser(req);
    const unreadCount = await this.prisma.notification.count({
      where: { userId: user.id, readAt: null },
    });
    return { unreadCount };
  }

  async markAllRead(req: any) {
    const user = await this.accessService.requireUser(req);
    const result = await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  async getManufacturerDashboard(req: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    const assignedUnitIds =
      user.role === 'manufacturer_staff' ? await this.accessService.getAssignedUnitIds(user.id) : null;

    const [orders, publishedProductCount, batches, units] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          manufacturerBusinessId: business.id,
          ...(assignedUnitIds ? { productionUnitId: { in: assignedUnitIds } } : {}),
        },
        select: { status: true, subtotalPaise: true, deliveryChargePaise: true, totalPaise: true },
      }),
      this.prisma.product.count({
        where: { businessId: business.id, status: 'published' },
      }),
      this.prisma.inventoryBatch.findMany({
        where: {
          productionUnit: {
            businessId: business.id,
            ...(assignedUnitIds ? { id: { in: assignedUnitIds } } : {}),
          },
        },
        select: {
          productionUnitId: true,
          quantityOnHand: true,
          quantityReserved: true,
          expiryDate: true,
        },
      }),
      this.prisma.productionUnit.findMany({
        where: {
          businessId: business.id,
          ...(assignedUnitIds ? { id: { in: assignedUnitIds } } : {}),
        },
        select: { id: true, name: true, status: true },
      }),
    ]);

    const orderCountsByStatus: Record<string, number> = {};
    let completedSubtotalPaise = 0;
    let completedTotalPaise = 0;
    for (const o of orders) {
      orderCountsByStatus[o.status] = (orderCountsByStatus[o.status] ?? 0) + 1;
      if (o.status === 'completed') {
        completedSubtotalPaise += o.subtotalPaise;
        completedTotalPaise += o.totalPaise;
      }
    }

    const stockByUnit = units.map((unit) => {
      const unitBatches = batches.filter((b) => b.productionUnitId === unit.id);
      const onHand = unitBatches.reduce((sum, b) => sum + b.quantityOnHand, 0);
      const reserved = unitBatches.reduce((sum, b) => sum + b.quantityReserved, 0);
      return {
        unitId: unit.id,
        unitName: unit.name,
        status: unit.status,
        onHand,
        reserved,
        available: onHand - reserved,
      };
    });

    const leadDays = business.expiryAlertLeadDays;
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const alertCutoff =
      leadDays !== null && leadDays !== undefined
        ? new Date(todayUtc.getTime() + leadDays * 24 * 60 * 60 * 1000)
        : null;

    const expiringBatchCount = alertCutoff
      ? batches.filter(
          (b) => b.expiryDate && b.expiryDate <= alertCutoff && b.quantityOnHand - b.quantityReserved > 0,
        ).length
      : 0;

    return {
      orderCountsByStatus,
      totalOrders: orders.length,
      completedSubtotalPaise,
      completedTotalPaise,
      publishedProductCount,
      expiringBatchCount,
      stockByUnit,
      simulated: true,
    };
  }

  async getRetailerDashboard(req: any, branchId?: string) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'wrong_business_type', 'Retailer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    let scopedBranchIds: string[] | undefined;
    if (branchId) {
      await this.accessService.assertRetailerBranchAccess(user, branchId);
      scopedBranchIds = [branchId];
    } else if (user.role === 'retailer_staff') {
      scopedBranchIds = await this.accessService.getAssignedBranchIds(user.id);
    }

    const orders = await this.prisma.order.findMany({
      where: {
        retailerBusinessId: business.id,
        ...(scopedBranchIds ? { retailerBranchId: { in: scopedBranchIds } } : {}),
      },
      include: {
        manufacturerBusiness: { select: { id: true, displayName: true } },
        retailerBranch: { select: { id: true, name: true } },
        payment: { select: { method: true, status: true } },
        delivery: { select: { mode: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const completedSpendPaise = orders
      .filter((o) => o.status === 'completed')
      .reduce((sum, o) => sum + o.totalPaise, 0);

    const activeOrdersCount = orders.filter(
      (o) => !['completed', 'rejected', 'cancelled', 'exception'].includes(o.status),
    ).length;

    return {
      totalOrders: orders.length,
      activeOrdersCount,
      completedSpendPaise,
      recentOrders: orders.slice(0, 10),
      simulated: true,
    };
  }
}
