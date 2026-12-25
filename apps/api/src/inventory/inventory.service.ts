import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service.js';
import { isNonEmptyString, throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

function parseOptionalDate(value: unknown, field: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throwApiError(400, 'validation_failed', `${field} must be a YYYY-MM-DD date.`);
  }
  const parsed = new Date(`${value.trim()}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throwApiError(400, 'validation_failed', `${field} is not a valid date.`);
  }
  return parsed;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  private async resolveAllowedUnitIds(req: any, requestedUnitId?: string) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    if (requestedUnitId) {
      const unit = await this.accessService.assertManufacturerUnitAccess(user, requestedUnitId);
      return { user, business, unitIds: [unit.id] };
    }

    if (user.role === 'manufacturer_owner') {
      const units = await this.prisma.productionUnit.findMany({
        where: { businessId: business.id },
        select: { id: true },
      });
      return { user, business, unitIds: units.map((u) => u.id) };
    }

    const assignedUnitIds = await this.accessService.getAssignedUnitIds(user.id);
    return { user, business, unitIds: assignedUnitIds };
  }

  private isWithinLeadTime(expiryDate: Date | null, leadDays: number | null): boolean {
    if (!expiryDate || leadDays === null || leadDays === undefined) {
      return false;
    }
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const cutoff = new Date(todayUtc.getTime() + leadDays * 24 * 60 * 60 * 1000);
    return expiryDate <= cutoff;
  }

  private serializeBatch(batch: any, leadDays: number | null) {
    const quantityAvailable = Math.max(0, batch.quantityOnHand - batch.quantityReserved);
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const isExpired = Boolean(batch.expiryDate && batch.expiryDate < todayUtc);
    return {
      ...batch,
      manufacturingDate: batch.manufacturingDate ? batch.manufacturingDate.toISOString().slice(0, 10) : null,
      expiryDate: batch.expiryDate ? batch.expiryDate.toISOString().slice(0, 10) : null,
      quantityAvailable,
      isExpired,
      withinAlertLeadTime: this.isWithinLeadTime(batch.expiryDate, leadDays),
    };
  }

  async listInventory(req: any, productionUnitId?: string, variantId?: string) {
    const { business, unitIds } = await this.resolveAllowedUnitIds(req, productionUnitId);

    const batches = await this.prisma.inventoryBatch.findMany({
      where: {
        productionUnitId: { in: unitIds },
        ...(variantId ? { variantId } : {}),
      },
      include: {
        productionUnit: { select: { id: true, name: true, status: true } },
        variant: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                brandName: true,
                categoryId: true,
                category: true,
                imageUrl: true,
              },
            },
          },
        },
      },
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
    });

    return batches.map((batch) => this.serializeBatch(batch, business.expiryAlertLeadDays));
  }

  async listMovements(req: any, productionUnitId?: string, variantId?: string) {
    const { unitIds } = await this.resolveAllowedUnitIds(req, productionUnitId);

    return this.prisma.stockMovement.findMany({
      where: {
        batch: {
          productionUnitId: { in: unitIds },
          ...(variantId ? { variantId } : {}),
        },
      },
      include: {
        actor: { select: { id: true, fullName: true, email: true, role: true } },
        batch: {
          include: {
            productionUnit: { select: { id: true, name: true } },
            variant: {
              select: {
                id: true,
                sku: true,
                displayName: true,
                product: { select: { id: true, name: true, brandName: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
  }

  async listExpiries(req: any, productionUnitId?: string) {
    const { business, unitIds } = await this.resolveAllowedUnitIds(req, productionUnitId);

    const batches = await this.prisma.inventoryBatch.findMany({
      where: {
        productionUnitId: { in: unitIds },
        expiryDate: { not: null },
        quantityOnHand: { gt: 0 },
      },
      include: {
        productionUnit: { select: { id: true, name: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            displayName: true,
            saleUnit: true,
            product: { select: { id: true, name: true, brandName: true } },
          },
        },
      },
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
    });

    return batches.map((batch) => this.serializeBatch(batch, business.expiryAlertLeadDays));
  }

  async receiveStock(req: any, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    const productionUnitId = String(input?.productionUnitId ?? '').trim();
    const variantId = String(input?.variantId ?? '').trim();
    const quantity = Number(input?.quantity);
    const reason = String(input?.reason ?? 'Production receipt').trim();

    if (!productionUnitId || !variantId) {
      throwApiError(400, 'validation_failed', 'productionUnitId and variantId are required.');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throwApiError(400, 'validation_failed', 'quantity must be a positive integer.');
    }
    if (!isNonEmptyString(reason, 2, 500)) {
      throwApiError(400, 'validation_failed', 'reason must be 2 to 500 characters.');
    }

    const unit = await this.accessService.assertManufacturerUnitAccess(user, productionUnitId);
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, businessId: business.id },
      include: {
        product: {
          include: { category: true },
        },
      },
    });
    if (!variant) {
      throwApiError(404, 'variant_not_found', 'Product variant not found.');
    }

    const category = variant.product.category;
    const lotCode = input?.lotCode ? String(input.lotCode).trim() : null;
    const manufacturingDate = parseOptionalDate(input?.manufacturingDate, 'manufacturingDate');
    const expiryDate = parseOptionalDate(input?.expiryDate, 'expiryDate');

    if (category.tracksBatches && !lotCode) {
      throwApiError(400, 'validation_failed', `Category "${category.name}" tracks batches; lotCode is required.`);
    }
    if (!category.tracksBatches && lotCode) {
      throwApiError(
        400,
        'validation_failed',
        `Category "${category.name}" does not track batches; omit lotCode.`,
      );
    }
    if (category.tracksExpiry && !expiryDate) {
      throwApiError(400, 'validation_failed', `Category "${category.name}" tracks expiry; expiryDate is required.`);
    }
    if (!category.tracksExpiry && expiryDate) {
      throwApiError(
        400,
        'validation_failed',
        `Category "${category.name}" does not track expiry; omit expiryDate.`,
      );
    }
    if (manufacturingDate && expiryDate && expiryDate < manufacturingDate) {
      throwApiError(400, 'validation_failed', 'expiryDate cannot be earlier than manufacturingDate.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let batch: any;
      if (lotCode === null) {
        const existingRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "InventoryBatch"
          WHERE "variantId" = ${variant.id}
            AND "productionUnitId" = ${unit.id}
            AND "lotCode" IS NULL
          FOR UPDATE
        `;
        if (existingRows.length > 0) {
          batch = await tx.inventoryBatch.update({
            where: { id: existingRows[0].id },
            data: {
              quantityOnHand: { increment: quantity },
              ...(manufacturingDate ? { manufacturingDate } : {}),
            },
          });
        } else {
          batch = await tx.inventoryBatch.create({
            data: {
              variantId: variant.id,
              productionUnitId: unit.id,
              lotCode: null,
              manufacturingDate,
              expiryDate: null,
              quantityOnHand: quantity,
              quantityReserved: 0,
            },
          });
        }
      } else {
        const existingRows = await tx.$queryRaw<Array<{ id: string; expiryDate: Date | null }>>`
          SELECT "id", "expiryDate" FROM "InventoryBatch"
          WHERE "variantId" = ${variant.id}
            AND "productionUnitId" = ${unit.id}
            AND "lotCode" = ${lotCode}
          FOR UPDATE
        `;
        if (existingRows.length > 0) {
          const existingExpiry = existingRows[0].expiryDate
            ? existingRows[0].expiryDate.toISOString().slice(0, 10)
            : null;
          const incomingExpiry = expiryDate ? expiryDate.toISOString().slice(0, 10) : null;
          if (existingExpiry && incomingExpiry && existingExpiry !== incomingExpiry) {
            throwApiError(
              409,
              'lot_expiry_conflict',
              `Lot ${lotCode} already exists with expiryDate ${existingExpiry}; cannot receive stock into the same lot with expiryDate ${incomingExpiry}.`,
            );
          }

          batch = await tx.inventoryBatch.update({
            where: { id: existingRows[0].id },
            data: {
              quantityOnHand: { increment: quantity },
              ...(manufacturingDate ? { manufacturingDate } : {}),
              ...(expiryDate ? { expiryDate } : {}),
            },
          });
        } else {
          batch = await tx.inventoryBatch.create({
            data: {
              variantId: variant.id,
              productionUnitId: unit.id,
              lotCode,
              manufacturingDate,
              expiryDate,
              quantityOnHand: quantity,
              quantityReserved: 0,
            },
          });
        }
      }

      await tx.stockMovement.create({
        data: {
          batchId: batch.id,
          movementType: 'receipt',
          onHandDelta: quantity,
          reservedDelta: 0,
          reason,
          actorUserId: user.id,
        },
      });

      return batch;
    });

    return this.serializeBatch(result, business.expiryAlertLeadDays);
  }

  async adjustStock(req: any, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    const batchId = String(input?.batchId ?? '').trim();
    const onHandDelta = Number(input?.onHandDelta);
    const reason = String(input?.reason ?? '').trim();

    if (!batchId) {
      throwApiError(400, 'validation_failed', 'batchId is required.');
    }
    if (!Number.isInteger(onHandDelta) || onHandDelta === 0) {
      throwApiError(400, 'validation_failed', 'onHandDelta must be a non-zero integer.');
    }
    if (!isNonEmptyString(reason, 3, 500)) {
      throwApiError(400, 'validation_failed', 'Adjustment reason (3-500 characters) is required.');
    }

    const batchInfo = await this.prisma.inventoryBatch.findUnique({
      where: { id: batchId },
      include: { productionUnit: true },
    });
    if (!batchInfo || batchInfo.productionUnit.businessId !== business.id) {
      throwApiError(404, 'batch_not_found', 'Inventory batch not found.');
    }
    await this.accessService.assertManufacturerUnitAccess(user, batchInfo.productionUnitId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; quantityOnHand: number; quantityReserved: number }>>`
        SELECT "id", "quantityOnHand", "quantityReserved"
        FROM "InventoryBatch"
        WHERE "id" = ${batchId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throwApiError(404, 'batch_not_found', 'Inventory batch not found.');
      }

      const row = locked[0];
      const nextOnHand = row.quantityOnHand + onHandDelta;
      if (nextOnHand < 0 || nextOnHand < row.quantityReserved) {
        throwApiError(
          409,
          'insufficient_available_stock',
          `Adjustment would drop on-hand quantity (${nextOnHand}) below reserved quantity (${row.quantityReserved}).`,
        );
      }

      const saved = await tx.inventoryBatch.update({
        where: { id: batchId },
        data: { quantityOnHand: nextOnHand },
      });

      await tx.stockMovement.create({
        data: {
          batchId,
          movementType: 'adjustment',
          onHandDelta,
          reservedDelta: 0,
          reason,
          actorUserId: user.id,
        },
      });

      return saved;
    });

    return this.serializeBatch(updated, business.expiryAlertLeadDays);
  }
}
