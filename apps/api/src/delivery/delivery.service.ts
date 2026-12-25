import { Injectable } from '@nestjs/common';
import { DeliveryStatus } from '@prisma/client';
import { AccessService } from '../common/access.service.js';
import { isNonEmptyString, throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DeliveryProviderRegistry } from './delivery.provider.js';

const ALLOWED_DELIVERY_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  not_started: ['assigned'],
  assigned: ['in_transit', 'delivered', 'exception'],
  in_transit: ['delivered', 'exception'],
  delivered: [],
  exception: [],
};

@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
    private readonly providerRegistry: DeliveryProviderRegistry,
  ) {}

  async listProviders(req: any) {
    await this.accessService.requireUser(req);
    return this.providerRegistry.listProviders();
  }

  private async getScopedOrderForRead(req: any, orderId: string) {
    const user = await this.accessService.requireUser(req);
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        delivery: {
          include: {
            events: {
              include: { actor: { select: { id: true, fullName: true, role: true } } },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!order) {
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    if (user.role === 'platform_admin') {
      return { user, order };
    }

    if (user.role === 'manufacturer_owner' && order.manufacturerBusinessId === user.businessId) {
      return { user, order };
    }

    if (user.role === 'manufacturer_staff' && order.manufacturerBusinessId === user.businessId) {
      const unitIds = await this.accessService.getAssignedUnitIds(user.id);
      if (order.productionUnitId && unitIds.includes(order.productionUnitId)) {
        return { user, order };
      }
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    if (user.role === 'retailer_owner' && order.retailerBusinessId === user.businessId) {
      return { user, order };
    }

    if (user.role === 'retailer_staff' && order.retailerBusinessId === user.businessId) {
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      if (branchIds.includes(order.retailerBranchId)) {
        return { user, order };
      }
      throwApiError(404, 'order_not_found', 'Order not found.');
    }

    throwApiError(404, 'order_not_found', 'Order not found.');
  }

  async getOrderDelivery(req: any, orderId: string) {
    const { order } = await this.getScopedOrderForRead(req, orderId);
    return order.delivery ?? null;
  }

  async recordDeliveryEvent(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrderForRead(req, orderId);

    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'manufacturer_only', 'Only the manufacturer or assigned production unit staff can update delivery status.');
    }

    if (!order.delivery) {
      throwApiError(409, 'delivery_not_started', 'Order must be dispatched before recording delivery events.');
    }
    if (order.status !== 'dispatched') {
      throwApiError(
        409,
        'invalid_order_state',
        `Delivery events can only be recorded while order is dispatched (current: ${order.status}).`,
      );
    }

    const manufacturer = await this.prisma.business.findUnique({ where: { id: order.manufacturerBusinessId } });
    if (manufacturer?.status === 'suspended') {
      throwApiError(
        409,
        'business_suspended_inflight_unspecified',
        'Suspended business cannot mutate in-flight fulfilment.',
      );
    }

    const nextStatus = String(input?.status ?? '') as DeliveryStatus;
    if (!['in_transit', 'delivered', 'exception'].includes(nextStatus)) {
      throwApiError(400, 'validation_failed', 'status must be in_transit, delivered, or exception.');
    }

    const currentStatus = order.delivery.status;
    if (!ALLOWED_DELIVERY_TRANSITIONS[currentStatus].includes(nextStatus)) {
      throwApiError(
        409,
        'invalid_delivery_state',
        `Cannot transition delivery from ${currentStatus} to ${nextStatus}.`,
      );
    }

    const note = input?.note ? String(input.note).trim() : null;
    const proofOfDeliveryNote = input?.proofOfDeliveryNote ? String(input.proofOfDeliveryNote).trim() : null;
    const trackingReference = input?.trackingReference ? String(input.trackingReference).trim() : undefined;

    if (nextStatus === 'delivered' && !isNonEmptyString(proofOfDeliveryNote, 2, 500)) {
      throwApiError(400, 'validation_failed', 'proofOfDeliveryNote is required when marking delivery as delivered.');
    }
    if (nextStatus === 'exception' && !isNonEmptyString(note, 3, 500)) {
      throwApiError(400, 'validation_failed', 'note is required when recording a delivery exception.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: DeliveryStatus }>>`
        SELECT "id", "status" FROM "Delivery" WHERE "id" = ${order.delivery!.id} FOR UPDATE
      `;
      if (!locked.length || !ALLOWED_DELIVERY_TRANSITIONS[locked[0].status].includes(nextStatus)) {
        throwApiError(
          409,
          'invalid_delivery_state',
          `Delivery status changed concurrently and cannot transition to ${nextStatus}.`,
        );
      }

      await tx.delivery.update({
        where: { id: order.delivery!.id },
        data: {
          status: nextStatus,
          ...(proofOfDeliveryNote ? { proofOfDeliveryNote } : {}),
          ...(trackingReference !== undefined ? { trackingReference: trackingReference || null } : {}),
        },
      });

      await tx.deliveryEvent.create({
        data: {
          deliveryId: order.delivery!.id,
          fromStatus: locked[0].status,
          toStatus: nextStatus,
          note: note ?? (proofOfDeliveryNote ? `POD: ${proofOfDeliveryNote}` : null),
          actorUserId: user.id,
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'delivery_updated',
        title: `Delivery ${nextStatus.replace(/_/g, ' ')} for ${order.orderNumber}`,
        body: note ?? proofOfDeliveryNote ?? `Delivery status updated to ${nextStatus}.`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.delivery.findUnique({
        where: { id: order.delivery!.id },
        include: {
          events: {
            include: { actor: { select: { id: true, fullName: true, role: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    });

    return updated;
  }
}
