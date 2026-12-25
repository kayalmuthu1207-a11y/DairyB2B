import { Injectable } from '@nestjs/common';
import {
  DeliveryMode,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { AccessService } from '../common/access.service.js';
import { isNonEmptyString, throwApiError } from '../common/errors.js';
import { DeliveryProviderRegistry } from '../delivery/delivery.provider.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

function addDaysIst(days: number): Date {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const target = new Date(
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + days),
  );
  return target;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
    private readonly paymentsService: PaymentsService,
    private readonly deliveryProviders: DeliveryProviderRegistry,
  ) {}

  private async requireApprovedRetailer(req: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only retailer accounts can manage carts and place orders.');
    }
    const business = await this.accessService.requireBusiness(user);
    if (business.status !== 'approved') {
      throwApiError(403, 'business_not_approved', 'Your retailer business must be approved before ordering.');
    }
    return { user, business };
  }

  async getCart(req: any) {
    const { user } = await this.requireApprovedRetailer(req);
    const cart = await this.prisma.cart.findUnique({
      where: { userId: user.id },
      include: {
        manufacturerBusiness: {
          include: {
            registeredAddress: true,
            manufacturerDeliverySettings: true,
          },
        },
        retailerBranch: {
          include: { address: true },
        },
        items: {
          include: {
            variant: {
              include: {
                product: {
                  include: { category: true },
                },
                priceTiers: { orderBy: { minQuantity: 'asc' } },
                unitAvailabilities: {
                  where: { isAvailable: true, productionUnit: { status: 'active' } },
                },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!cart) {
      return {
        id: null,
        manufacturerBusinessId: null,
        retailerBranchId: null,
        manufacturerBusiness: null,
        retailerBranch: null,
        items: [],
      };
    }

    return cart;
  }

  async replaceCart(req: any, input: any) {
    const { user } = await this.requireApprovedRetailer(req);

    const rawItems = Array.isArray(input?.items) ? input.items : [];
    if (rawItems.length === 0) {
      await this.prisma.cart.deleteMany({ where: { userId: user.id } });
      return this.getCart(req);
    }

    const manufacturerBusinessId = String(input?.manufacturerBusinessId ?? '').trim();
    const retailerBranchId = input?.retailerBranchId ? String(input.retailerBranchId).trim() : null;

    if (retailerBranchId) {
      const branch = await this.accessService.assertRetailerBranchAccess(user, retailerBranchId);
      if (branch.status !== 'active') {
        throwApiError(409, 'inactive_branch', 'Selected receiving branch is inactive.');
      }
    }

    const deduped = new Map<string, number>();
    for (const item of rawItems) {
      const variantId = String(item?.variantId ?? '').trim();
      const quantity = Number(item?.quantity);
      if (!variantId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) {
        throwApiError(400, 'validation_failed', 'Each cart item requires a valid variantId and positive integer quantity.');
      }
      deduped.set(variantId, (deduped.get(variantId) ?? 0) + quantity);
      if (deduped.get(variantId)! > 1000000) {
        throwApiError(400, 'validation_failed', 'Combined quantity per variant cannot exceed 1000000.');
      }
    }

    const variantIds = Array.from(deduped.keys());
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: {
        product: { include: { business: true } },
        unitAvailabilities: {
          where: { isAvailable: true, productionUnit: { status: 'active' } },
          select: { productionUnitId: true },
        },
      },
    });

    if (variants.length !== variantIds.length) {
      throwApiError(404, 'variant_not_found', 'One or more variants were not found.');
    }

    const manufacturerIds = new Set(variants.map((v) => v.businessId));
    if (manufacturerIds.size > 1) {
      throwApiError(409, 'mixed_manufacturer_cart', 'A cart can contain products from only one manufacturer at a time.');
    }

    const resolvedManufacturerId = variants[0].businessId;
    if (manufacturerBusinessId && manufacturerBusinessId !== resolvedManufacturerId) {
      throwApiError(409, 'mixed_manufacturer_cart', 'All cart variants must belong to the selected manufacturer.');
    }

    const manufacturer = variants[0].product.business;
    if (manufacturer.status !== 'approved') {
      throwApiError(409, 'manufacturer_unavailable', 'Manufacturer is not approved for marketplace ordering.');
    }

    for (const v of variants) {
      if (v.status !== 'active' || v.product.status !== 'published') {
        throwApiError(409, 'variant_unavailable', `${v.product.name} (${v.displayName}) is not currently published.`);
      }
      if (v.unitAvailabilities.length === 0) {
        throwApiError(
          409,
          'variant_unavailable',
          `${v.product.name} (${v.displayName}) is not available at any active production unit.`,
        );
      }
      const requestedQty = deduped.get(v.id) ?? 0;
      if (requestedQty < v.moq) {
        throwApiError(
          400,
          'validation_failed',
          `Quantity (${requestedQty}) for ${v.product.name} (${v.displayName}) is below the MOQ (${v.moq}).`,
          [{ field: 'quantity', value: requestedQty, moq: v.moq }],
        );
      }
      if (v.quantityIncrement && (requestedQty - v.moq) % v.quantityIncrement !== 0) {
        throwApiError(
          400,
          'validation_failed',
          `Quantity (${requestedQty}) for ${v.product.name} (${v.displayName}) must follow increment step ${v.quantityIncrement} starting from MOQ ${v.moq}.`,
          [{ field: 'quantity', value: requestedQty, moq: v.moq, quantityIncrement: v.quantityIncrement }],
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.cart.deleteMany({ where: { userId: user.id } });
      await tx.cart.create({
        data: {
          userId: user.id,
          manufacturerBusinessId: resolvedManufacturerId,
          retailerBranchId,
          items: {
            create: Array.from(deduped.entries()).map(([variantId, quantity]) => ({
              variantId,
              quantity,
            })),
          },
        },
      });
    });

    return this.getCart(req);
  }

  async clearCart(req: any) {
    const { user } = await this.requireApprovedRetailer(req);
    await this.prisma.cart.deleteMany({ where: { userId: user.id } });
    return { cleared: true };
  }

  private async buildQuoteData(
    tx: Prisma.TransactionClient | PrismaService,
    userId: string,
    retailerBusinessId: string,
    paymentMethod: PaymentMethod,
    overrideBranchId?: string | null,
  ) {
    const cart = await tx.cart.findUnique({
      where: { userId },
      include: {
        manufacturerBusiness: {
          include: { manufacturerDeliverySettings: true },
        },
        items: {
          include: {
            variant: {
              include: {
                product: true,
                priceTiers: { orderBy: { minQuantity: 'asc' } },
                unitAvailabilities: {
                  where: { isAvailable: true, productionUnit: { status: 'active' } },
                },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!cart || cart.items.length === 0) {
      throwApiError(409, 'empty_cart', 'Your cart is empty.');
    }

    if (cart.manufacturerBusiness.status !== 'approved') {
      throwApiError(409, 'manufacturer_unavailable', 'Manufacturer is not currently approved for ordering.');
    }

    const branchId = overrideBranchId ?? cart.retailerBranchId;
    if (branchId) {
      const branch = await tx.retailerBranch.findFirst({
        where: { id: branchId, businessId: retailerBusinessId },
      });
      if (!branch) {
        throwApiError(404, 'retailer_branch_not_found', 'Receiving branch not found.');
      }
      if (branch.status !== 'active') {
        throwApiError(409, 'inactive_branch', 'Receiving branch is inactive.');
      }
    }

    const deliverySetting = cart.manufacturerBusiness.manufacturerDeliverySettings;
    if (!deliverySetting) {
      throwApiError(
        409,
        'delivery_charge_not_configured',
        'Manufacturer has not configured delivery charge settings yet.',
      );
    }

    const lines = cart.items.map((item) => {
      const variant = item.variant;
      if (variant.status !== 'active' || variant.product.status !== 'published') {
        throwApiError(409, 'variant_unavailable', `${variant.product.name} is no longer published.`);
      }
      if (variant.unitAvailabilities.length === 0) {
        throwApiError(
          409,
          'variant_unavailable',
          `${variant.product.name} (${variant.displayName}) is not available at any active production unit.`,
        );
      }
      if (item.quantity < variant.moq) {
        throwApiError(
          400,
          'validation_failed',
          `Quantity (${item.quantity}) for ${variant.product.name} is below the MOQ (${variant.moq}).`,
          [{ field: 'quantity', value: item.quantity, moq: variant.moq }],
        );
      }
      if (variant.quantityIncrement && (item.quantity - variant.moq) % variant.quantityIncrement !== 0) {
        throwApiError(
          400,
          'validation_failed',
          `Quantity (${item.quantity}) for ${variant.product.name} must follow increment step ${variant.quantityIncrement} starting from MOQ ${variant.moq}.`,
          [{ field: 'quantity', value: item.quantity, moq: variant.moq, quantityIncrement: variant.quantityIncrement }],
        );
      }

      const qualifyingTiers = variant.priceTiers.filter((t) => t.minQuantity <= item.quantity);
      if (qualifyingTiers.length === 0) {
        throwApiError(409, 'no_price_tier', `No price tier qualifies for ${variant.product.name} at quantity ${item.quantity}.`);
      }

      const selectedTier = qualifyingTiers.reduce((best, curr) =>
        curr.minQuantity > best.minQuantity ? curr : best,
      );

      const lineTotalPaise = selectedTier.unitPricePaise * item.quantity;
      return {
        variantId: variant.id,
        snapshot: {
          productName: variant.product.name,
          brandName: variant.product.brandName,
          variantName: variant.displayName,
          sku: variant.sku,
          packageDescription: variant.packageDescription,
          saleUnit: variant.saleUnit,
        },
        quantity: item.quantity,
        tierMinQuantity: selectedTier.minQuantity,
        unitPricePaise: selectedTier.unitPricePaise,
        lineTotalPaise,
      };
    });

    const subtotalPaise = lines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
    if (
      deliverySetting.minimumOrderPaise !== null &&
      subtotalPaise < deliverySetting.minimumOrderPaise
    ) {
      throwApiError(
        409,
        'minimum_order_not_met',
        `Merchandise subtotal (₹${(subtotalPaise / 100).toFixed(2)}) is below the manufacturer minimum order of ₹${(deliverySetting.minimumOrderPaise / 100).toFixed(2)}.`,
      );
    }

    const deliveryChargePaise = deliverySetting.chargePaise;
    const totalPaise = subtotalPaise + deliveryChargePaise;
    if (!Number.isSafeInteger(totalPaise) || totalPaise < 0 || totalPaise > 2147483647) {
      throwApiError(400, 'order_total_out_of_range', 'Order total exceeds the supported amount.');
    }

    let credit: Record<string, unknown> | null = null;
    let dueDate: Date | null = null;

    if (paymentMethod === 'business_credit') {
      const approval = await tx.creditApproval.findUnique({
        where: {
          manufacturerBusinessId_retailerBusinessId: {
            manufacturerBusinessId: cart.manufacturerBusinessId,
            retailerBusinessId,
          },
        },
      });
      if (!approval || approval.status !== 'approved') {
        throwApiError(
          403,
          'credit_not_approved',
          'Your retailer business does not have active credit approval with this manufacturer.',
        );
      }

      const outstandingPaise = await this.paymentsService.computeCreditOutstanding(
        tx,
        cart.manufacturerBusinessId,
        retailerBusinessId,
      );
      const projectedOutstandingPaise = outstandingPaise + totalPaise;

      if (approval.creditLimitPaise !== null && projectedOutstandingPaise > approval.creditLimitPaise) {
        throwApiError(
          409,
          'credit_limit_exceeded',
          `Order would exceed your approved credit limit of ₹${(approval.creditLimitPaise / 100).toFixed(2)}.`,
        );
      }

      dueDate = approval.paymentTermDays ? addDaysIst(approval.paymentTermDays) : null;
      credit = {
        termsText: approval.termsText,
        creditLimitPaise: approval.creditLimitPaise,
        paymentTermDays: approval.paymentTermDays,
        outstandingPaise,
        projectedOutstandingPaise,
        dueDate: dueDate ? dueDate.toISOString().slice(0, 10) : null,
      };
    }

    return {
      cartId: cart.id,
      manufacturerBusinessId: cart.manufacturerBusinessId,
      retailerBranchId: branchId,
      lines,
      subtotalPaise,
      deliveryChargePaise,
      deliveryConditionsNote: deliverySetting.conditionsNote,
      minimumOrderPaise: deliverySetting.minimumOrderPaise,
      taxPaise: null,
      totalPaise,
      currency: 'INR',
      paymentMethod,
      credit,
      dueDate,
      simulated: true,
    };
  }

  async quoteCart(req: any, input: any) {
    const { user, business } = await this.requireApprovedRetailer(req);
    const paymentMethod = (input?.paymentMethod ?? 'pay_on_delivery') as PaymentMethod;
    if (!['prepaid', 'pay_on_delivery', 'business_credit'].includes(paymentMethod)) {
      throwApiError(400, 'validation_failed', 'paymentMethod must be prepaid, pay_on_delivery, or business_credit.');
    }

    const overrideBranchId = input?.retailerBranchId ? String(input.retailerBranchId).trim() : undefined;
    if (overrideBranchId) {
      await this.accessService.assertRetailerBranchAccess(user, overrideBranchId);
    }

    const quote = await this.buildQuoteData(this.prisma, user.id, business.id, paymentMethod, overrideBranchId);
    return {
      manufacturerBusinessId: quote.manufacturerBusinessId,
      retailerBranchId: quote.retailerBranchId,
      lines: quote.lines,
      subtotalPaise: quote.subtotalPaise,
      deliveryChargePaise: quote.deliveryChargePaise,
      deliveryConditionsNote: quote.deliveryConditionsNote,
      minimumOrderPaise: quote.minimumOrderPaise,
      taxPaise: null,
      totalPaise: quote.totalPaise,
      currency: 'INR',
      paymentMethod: quote.paymentMethod,
      credit: quote.credit,
      simulated: true,
    };
  }

  async createOrder(req: any, idempotencyKeyHeader: string | undefined, input: any) {
    const { user, business } = await this.requireApprovedRetailer(req);

    const idempotencyKey = String(idempotencyKeyHeader ?? '').trim();
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 80) {
      throwApiError(
        400,
        'validation_failed',
        'Idempotency-Key header is required (8 to 80 visible characters).',
      );
    }

    const paymentMethod = (input?.paymentMethod ?? 'pay_on_delivery') as PaymentMethod;
    if (!['prepaid', 'pay_on_delivery', 'business_credit'].includes(paymentMethod)) {
      throwApiError(400, 'validation_failed', 'paymentMethod must be prepaid, pay_on_delivery, or business_credit.');
    }

    const overrideBranchId = input?.retailerBranchId ? String(input.retailerBranchId).trim() : undefined;
    if (overrideBranchId) {
      await this.accessService.assertRetailerBranchAccess(user, overrideBranchId);
    }

    const cartSnapshot = await this.prisma.cart.findUnique({
      where: { userId: user.id },
      include: { items: { orderBy: { variantId: 'asc' } } },
    });

    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          paymentMethod,
          branchId: overrideBranchId ?? cartSnapshot?.retailerBranchId ?? null,
          manufacturerBusinessId: cartSnapshot?.manufacturerBusinessId ?? null,
          items: (cartSnapshot?.items ?? []).map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        }),
      )
      .digest('hex');

    const order = await this.prisma.$transaction(async (tx) => {
      // Advisory lock serializes concurrent checkouts, sequential DL-XXXX generation, and credit checks
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(918273645)`;

      const existingKey = await tx.idempotencyKey.findUnique({
        where: {
          userId_idempotencyKey: {
            userId: user.id,
            idempotencyKey,
          },
        },
      });

      if (existingKey && existingKey.orderId) {
        if (existingKey.requestHash !== requestHash) {
          const originalOrder = await tx.order.findUnique({
            where: { id: existingKey.orderId },
            include: {
              items: true,
              payment: true,
              statusEvents: { orderBy: { createdAt: 'asc' } },
              retailerBusiness: { select: { id: true, displayName: true } },
              retailerBranch: { include: { address: true } },
              manufacturerBusiness: { select: { id: true, displayName: true } },
            },
          });
          const orderMatchesReplay =
            originalOrder &&
            originalOrder.payment?.method === paymentMethod &&
            (!overrideBranchId || originalOrder.retailerBranchId === overrideBranchId);

          if (cartSnapshot?.items.length || !orderMatchesReplay) {
            throwApiError(409, 'idempotency_conflict', 'Idempotency-Key was already used with different order parameters.');
          }
          return originalOrder;
        }

        return tx.order.findUnique({
          where: { id: existingKey.orderId },
          include: {
            items: true,
            payment: true,
            statusEvents: { orderBy: { createdAt: 'asc' } },
            retailerBusiness: { select: { id: true, displayName: true } },
            retailerBranch: { include: { address: true } },
            manufacturerBusiness: { select: { id: true, displayName: true } },
          },
        });
      }

      const quote = await this.buildQuoteData(tx, user.id, business.id, paymentMethod, overrideBranchId);
      if (!quote.retailerBranchId) {
        throwApiError(400, 'validation_failed', 'A receiving retailer branch must be selected before checkout.');
      }
      await this.accessService.assertRetailerBranchAccess(user, quote.retailerBranchId);

      const orderCount = await tx.order.count();
      const orderNumber = `DL-${String(orderCount + 1).padStart(4, '0')}`;

      const initialPaymentStatus: PaymentStatus =
        paymentMethod === 'prepaid'
          ? 'awaiting_payment'
          : paymentMethod === 'pay_on_delivery'
            ? 'due_on_delivery'
            : 'on_credit';

      const created = await tx.order.create({
        data: {
          orderNumber,
          retailerBusinessId: business.id,
          retailerBranchId: quote.retailerBranchId,
          manufacturerBusinessId: quote.manufacturerBusinessId,
          placedByUserId: user.id,
          status: 'submitted',
          subtotalPaise: quote.subtotalPaise,
          deliveryChargePaise: quote.deliveryChargePaise,
          deliveryConditionsSnapshot: quote.deliveryConditionsNote,
          minimumOrderPaiseSnapshot: quote.minimumOrderPaise,
          taxPaise: null,
          totalPaise: quote.totalPaise,
          currency: 'INR',
          idempotencyKey,
          items: {
            create: quote.lines.map((line) => ({
              variantId: line.variantId,
              productName: `${line.snapshot.brandName} — ${line.snapshot.productName}`,
              variantName: line.snapshot.variantName,
              sku: line.snapshot.sku,
              packageDescription: line.snapshot.packageDescription,
              saleUnit: line.snapshot.saleUnit,
              quantity: line.quantity,
              unitPricePaise: line.unitPricePaise,
              tierMinQuantity: line.tierMinQuantity,
              lineTotalPaise: line.lineTotalPaise,
            })),
          },
          statusEvents: {
            create: {
              fromStatus: null,
              toStatus: 'submitted',
              reason: null,
              actorUserId: user.id,
            },
          },
          payment: {
            create: {
              method: paymentMethod,
              status: initialPaymentStatus,
              amountPaise: quote.totalPaise,
              dueDate: quote.dueDate,
              simulated: true,
            },
          },
        },
        include: {
          items: true,
          payment: true,
          statusEvents: true,
          retailerBusiness: { select: { id: true, displayName: true } },
          retailerBranch: { include: { address: true } },
          manufacturerBusiness: { select: { id: true, displayName: true } },
        },
      });

      await tx.idempotencyKey.upsert({
        where: {
          userId_idempotencyKey: {
            userId: user.id,
            idempotencyKey,
          },
        },
        update: {
          orderId: created.id,
          requestHash,
        },
        create: {
          userId: user.id,
          idempotencyKey,
          requestHash,
          orderId: created.id,
        },
      });

      await tx.cart.delete({ where: { id: quote.cartId } });

      await this.accessService.notifyBusinessOwners(tx, quote.manufacturerBusinessId, {
        type: 'order_submitted',
        title: `New order ${orderNumber} received`,
        body: `${business.displayName} placed order ${orderNumber} for ₹${(quote.totalPaise / 100).toFixed(2)}.`,
        entityType: 'order',
        entityId: created.id,
      });

      return created;
    });

    return order;
  }

  private orderInclude() {
    return {
      retailerBusiness: {
        select: { id: true, displayName: true, legalName: true, email: true, phone: true, gstin: true, fssaiNumber: true },
      },
      retailerBranch: { include: { address: true } },
      manufacturerBusiness: {
        select: { id: true, displayName: true, legalName: true, email: true, phone: true, gstin: true, fssaiNumber: true },
      },
      productionUnit: { include: { address: true } },
      placedBy: { select: { id: true, fullName: true, email: true } },
      items: {
        include: {
          variant: {
            select: {
              id: true,
              imageUrl: true,
              product: { select: { id: true, brandName: true, imageUrl: true } },
            },
          },
        },
      },
      statusEvents: {
        include: { actor: { select: { id: true, fullName: true, role: true } } },
        orderBy: { createdAt: 'asc' as const },
      },
      payment: {
        include: {
          transactions: {
            include: { actor: { select: { id: true, fullName: true, role: true } } },
            orderBy: { createdAt: 'asc' as const },
          },
        },
      },
      delivery: {
        include: {
          events: {
            include: { actor: { select: { id: true, fullName: true, role: true } } },
            orderBy: { createdAt: 'asc' as const },
          },
        },
      },
      invoice: true,
      stockReservations: {
        include: {
          batch: { select: { id: true, lotCode: true, expiryDate: true, manufacturingDate: true } },
        },
      },
      complaints: {
        include: {
          reportedBy: { select: { id: true, fullName: true } },
          evidence: true,
        },
        orderBy: { createdAt: 'desc' as const },
      },
    };
  }

  async listOrders(
    req: any,
    filters: { status?: string; branchId?: string; productionUnitId?: string; manufacturerBusinessId?: string },
  ) {
    const user = await this.accessService.requireUser(req);
    const where: Prisma.OrderWhereInput = {};

    if (user.role === 'platform_admin') {
      if (filters.manufacturerBusinessId) where.manufacturerBusinessId = filters.manufacturerBusinessId;
      if (filters.productionUnitId) where.productionUnitId = filters.productionUnitId;
      if (filters.branchId) where.retailerBranchId = filters.branchId;
    } else if (user.role === 'manufacturer_owner') {
      const business = await this.accessService.requireBusiness(user);
      where.manufacturerBusinessId = business.id;
      if (filters.productionUnitId) where.productionUnitId = filters.productionUnitId;
    } else if (user.role === 'manufacturer_staff') {
      const business = await this.accessService.requireBusiness(user);
      const unitIds = await this.accessService.getAssignedUnitIds(user.id);
      where.manufacturerBusinessId = business.id;
      if (filters.productionUnitId) {
        if (!unitIds.includes(filters.productionUnitId)) {
          return [];
        }
        where.productionUnitId = filters.productionUnitId;
      } else {
        where.productionUnitId = { in: unitIds };
      }
    } else if (user.role === 'retailer_owner') {
      const business = await this.accessService.requireBusiness(user);
      where.retailerBusinessId = business.id;
      if (filters.branchId) where.retailerBranchId = filters.branchId;
      if (filters.manufacturerBusinessId) where.manufacturerBusinessId = filters.manufacturerBusinessId;
    } else if (user.role === 'retailer_staff') {
      const business = await this.accessService.requireBusiness(user);
      const branchIds = await this.accessService.getAssignedBranchIds(user.id);
      where.retailerBusinessId = business.id;
      if (filters.branchId) {
        if (!branchIds.includes(filters.branchId)) {
          return [];
        }
        where.retailerBranchId = filters.branchId;
      } else {
        where.retailerBranchId = { in: branchIds };
      }
      if (filters.manufacturerBusinessId) where.manufacturerBusinessId = filters.manufacturerBusinessId;
    }

    if (filters.status) {
      where.status = filters.status as OrderStatus;
    }

    return this.prisma.order.findMany({
      where,
      include: this.orderInclude(),
      orderBy: { createdAt: 'desc' },
    });
  }

  private async getScopedOrder(req: any, orderId: string) {
    const user = await this.accessService.requireUser(req);
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: this.orderInclude(),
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

  async getOrderById(req: any, orderId: string) {
    const { order } = await this.getScopedOrder(req, orderId);
    return order;
  }

  private async assertManufacturerNotSuspended(manufacturerId: string, action: 'accept' | 'inflight') {
    const mfg = await this.prisma.business.findUnique({ where: { id: manufacturerId } });
    if (!mfg) throwApiError(404, 'business_not_found', 'Manufacturer not found.');
    if (mfg.status === 'suspended') {
      if (action === 'accept') {
        throwApiError(403, 'business_suspended', 'Suspended businesses cannot accept new orders.');
      }
      throwApiError(
        409,
        'business_suspended_inflight_unspecified',
        'Suspended business cannot mutate in-flight orders.',
      );
    }
    if (action === 'accept' && mfg.status !== 'approved') {
      throwApiError(403, 'business_not_approved', 'Only approved businesses can accept orders.');
    }
  }

  private async lockOrderForTransition(
    tx: Prisma.TransactionClient,
    orderId: string,
    allowedStatuses: OrderStatus[],
  ): Promise<{ id: string; status: OrderStatus; statusBeforeCancellation: OrderStatus | null }> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; status: OrderStatus; statusBeforeCancellation: OrderStatus | null }>
    >`
      SELECT "id", "status", "statusBeforeCancellation"
      FROM "Order"
      WHERE "id" = ${orderId}
      FOR UPDATE
    `;
    if (rows.length === 0) {
      throwApiError(404, 'order_not_found', 'Order not found.');
    }
    if (!allowedStatuses.includes(rows[0].status)) {
      throwApiError(
        409,
        'invalid_order_state',
        `Order state changed concurrently and cannot transition from ${rows[0].status}.`,
      );
    }
    return rows[0];
  }

  private async releaseActiveReservations(
    tx: Prisma.TransactionClient,
    orderId: string,
    actorUserId: string,
    reason: string,
  ) {
    const activeReservations = await tx.stockReservation.findMany({
      where: { orderId, status: 'active' },
    });
    if (activeReservations.length === 0) {
      return;
    }

    const batchIds = Array.from(new Set(activeReservations.map((r) => r.batchId))).sort();
    await tx.$queryRaw`
      SELECT "id" FROM "InventoryBatch" WHERE "id" = ANY(${batchIds}::text[]) ORDER BY "id" ASC FOR UPDATE
    `;

    const releaseByBatch = new Map<string, number>();
    for (const res of activeReservations) {
      releaseByBatch.set(res.batchId, (releaseByBatch.get(res.batchId) ?? 0) + res.quantity);
    }

    await tx.stockReservation.updateMany({
      where: { orderId, status: 'active' },
      data: { status: 'released' },
    });

    for (const [batchId, qty] of releaseByBatch.entries()) {
      await tx.inventoryBatch.update({
        where: { id: batchId },
        data: { quantityReserved: { decrement: qty } },
      });
      await tx.stockMovement.create({
        data: {
          batchId,
          movementType: 'release',
          onHandDelta: 0,
          reservedDelta: -qty,
          reason,
          actorUserId,
          orderId,
        },
      });
    }
  }

  async acceptOrder(req: any, orderId: string) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only the manufacturer owner can accept orders.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'accept');

    if (order.status !== 'submitted') {
      throwApiError(409, 'invalid_order_state', `Cannot accept order in status ${order.status}.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['submitted']);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(918273646)`;
      const invoiceCount = await tx.invoice.count();
      const invoiceNumber = `INV-${order.orderNumber}-${String(invoiceCount + 1).padStart(4, '0')}`;

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'accepted' },
      });

      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'submitted',
          toStatus: 'accepted',
          actorUserId: user.id,
        },
      });

      await tx.invoice.create({
        data: {
          orderId: order.id,
          invoiceNumber,
          status: 'issued',
          sellerSnapshot: {
            displayName: order.manufacturerBusiness.displayName,
            legalName: order.manufacturerBusiness.legalName,
            email: order.manufacturerBusiness.email,
            phone: order.manufacturerBusiness.phone,
            gstin: order.manufacturerBusiness.gstin,
            fssaiNumber: order.manufacturerBusiness.fssaiNumber,
            unverifiedDisclaimer: 'Submitted registration details; not verified against government registries.',
          },
          buyerSnapshot: {
            displayName: order.retailerBusiness.displayName,
            legalName: order.retailerBusiness.legalName,
            branchName: order.retailerBranch.name,
            branchAddress: order.retailerBranch.address,
            gstin: order.retailerBusiness.gstin,
            fssaiNumber: order.retailerBusiness.fssaiNumber,
          },
          lineSnapshot: order.items.map((i) => ({
            sku: i.sku,
            productName: i.productName,
            variantName: i.variantName,
            saleUnit: i.saleUnit,
            quantity: i.quantity,
            unitPricePaise: i.unitPricePaise,
            lineTotalPaise: i.lineTotalPaise,
          })),
          subtotalPaise: order.subtotalPaise,
          deliveryChargePaise: order.deliveryChargePaise,
          totalPaise: order.totalPaise,
          taxPaise: null,
          simulated: true,
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'order_accepted',
        title: `Order ${order.orderNumber} accepted`,
        body: `${order.manufacturerBusiness.displayName} accepted order ${order.orderNumber}.`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.order.findUnique({
        where: { id: order.id },
        include: this.orderInclude(),
      });
    });

    return updated;
  }

  private async voidUnsettledPayment(
    tx: Prisma.TransactionClient,
    orderId: string,
    actorUserId: string,
    note: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "orderId" = ${orderId} FOR UPDATE`;
    const payment = await tx.payment.findUnique({ where: { orderId } });
    if (!payment) return;
    const refund = ['payment_recorded', 'settled', 'credit_settled'].includes(payment.status);
    if (refund || ['awaiting_payment', 'due_on_delivery', 'on_credit'].includes(payment.status)) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: refund ? 'refunded' : 'void' },
      });
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          type: refund ? 'refund' : 'void',
          amountPaise: payment.amountPaise,
          note: refund ? `Simulated refund. ${note}` : note,
          actorUserId,
        },
      });
    }
  }

  async rejectOrder(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only the manufacturer owner can reject orders.');
    }
    if (order.status !== 'submitted') {
      throwApiError(409, 'invalid_order_state', `Cannot reject order in status ${order.status}.`);
    }

    const reason = String(input?.reason ?? '').trim();
    if (!isNonEmptyString(reason, 3, 500)) {
      throwApiError(400, 'validation_failed', 'Rejection reason (3-500 characters) is required.');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['submitted']);
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'rejected', rejectionReason: reason },
      });

      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'submitted',
          toStatus: 'rejected',
          reason,
          actorUserId: user.id,
        },
      });

      await this.voidUnsettledPayment(tx, order.id, user.id, `Voided on order rejection: ${reason}`);

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'order_rejected',
        title: `Order ${order.orderNumber} rejected`,
        body: `Reason: ${reason}`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async allocateOrder(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only the manufacturer owner can allocate stock to a production unit.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (order.status !== 'accepted') {
      throwApiError(409, 'invalid_order_state', `Order must be accepted before allocation (current: ${order.status}).`);
    }

    if (order.payment?.method === 'prepaid' && order.payment.status !== 'payment_recorded') {
      throwApiError(
        409,
        'prepayment_required',
        'Prepaid orders require simulated payment to be recorded before allocating inventory.',
      );
    }

    const productionUnitId = String(input?.productionUnitId ?? '').trim();
    if (!productionUnitId) {
      throwApiError(400, 'validation_failed', 'productionUnitId is required.');
    }

    const unit = await this.accessService.assertManufacturerUnitAccess(user, productionUnitId);
    if (unit.status !== 'active') {
      throwApiError(409, 'inactive_production_unit', 'Selected production unit is inactive.');
    }

    const variantIds = order.items.map((item) => item.variantId);
    const availabilities = await this.prisma.variantUnitAvailability.findMany({
      where: {
        productionUnitId: unit.id,
        variantId: { in: variantIds },
        isAvailable: true,
      },
    });
    if (availabilities.length !== new Set(variantIds).size) {
      throwApiError(
        409,
        'variant_not_available_at_unit',
        'One or more ordered variants are not marked available at the selected production unit.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock the order row to prevent concurrent duplicate allocations
      const lockedOrders = await tx.$queryRaw<Array<{ id: string; status: OrderStatus }>>`
        SELECT "id", "status" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE
      `;
      if (!lockedOrders.length || lockedOrders[0].status !== 'accepted') {
        throwApiError(409, 'invalid_order_state', 'Order is no longer in accepted state.');
      }

      // Lock all candidate batch rows in primary-key (id) order to prevent deadlocks
      const lockedBatches = await tx.$queryRaw<
        Array<{
          id: string;
          variantId: string;
          expiryDate: Date | null;
          createdAt: Date;
          quantityOnHand: number;
          quantityReserved: number;
        }>
      >`
        SELECT "id", "variantId", "expiryDate", "createdAt", "quantityOnHand", "quantityReserved"
        FROM "InventoryBatch"
        WHERE "productionUnitId" = ${unit.id}
          AND "variantId" = ANY(${variantIds}::text[])
        ORDER BY "id" ASC
        FOR UPDATE
      `;

      // Walk unexpired batches per item in FEFO order: earliest expiry first, null expiry last, then createdAt asc
      const now = new Date();
      const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

      const reservationsToCreate: Array<{
        orderItemId: string;
        batchId: string;
        quantity: number;
      }> = [];
      const batchDeltaMap = new Map<string, number>();

      for (const item of order.items) {
        const candidates = lockedBatches
          .filter(
            (b) =>
              b.variantId === item.variantId &&
              (b.expiryDate === null || b.expiryDate >= todayUtc),
          )
          .sort((a, b) => {
            if (a.expiryDate && b.expiryDate) {
              const diff = a.expiryDate.getTime() - b.expiryDate.getTime();
              if (diff !== 0) return diff;
            } else if (a.expiryDate && !b.expiryDate) {
              return -1;
            } else if (!a.expiryDate && b.expiryDate) {
              return 1;
            }
            return a.createdAt.getTime() - b.createdAt.getTime();
          });

        let remaining = item.quantity;
        for (const batch of candidates) {
          if (remaining <= 0) break;
          const alreadyTaking = batchDeltaMap.get(batch.id) ?? 0;
          const available = batch.quantityOnHand - batch.quantityReserved - alreadyTaking;
          if (available <= 0) continue;

          const take = Math.min(available, remaining);
          reservationsToCreate.push({
            orderItemId: item.id,
            batchId: batch.id,
            quantity: take,
          });
          batchDeltaMap.set(batch.id, alreadyTaking + take);
          remaining -= take;
        }

        if (remaining > 0) {
          throwApiError(
            409,
            'insufficient_stock',
            `Insufficient stock at ${unit.name} for ${item.productName} (${item.variantName}). Short by ${remaining} units.`,
          );
        }
      }

      // Persist all reservations, batch reserved counts, and stock movements atomically
      for (const resRow of reservationsToCreate) {
        await tx.stockReservation.create({
          data: {
            orderId: order.id,
            orderItemId: resRow.orderItemId,
            batchId: resRow.batchId,
            quantity: resRow.quantity,
            status: 'active',
          },
        });
      }

      for (const [batchId, reserveQty] of batchDeltaMap.entries()) {
        await tx.inventoryBatch.update({
          where: { id: batchId },
          data: { quantityReserved: { increment: reserveQty } },
        });
        await tx.stockMovement.create({
          data: {
            batchId,
            movementType: 'reservation',
            onHandDelta: 0,
            reservedDelta: reserveQty,
            reason: `FEFO reservation for order ${order.orderNumber}`,
            actorUserId: user.id,
            orderId: order.id,
          },
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          productionUnitId: unit.id,
          status: 'reserved',
        },
      });

      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'accepted',
          toStatus: 'reserved',
          reason: `Allocated FEFO at ${unit.name}`,
          actorUserId: user.id,
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'order_reserved',
        title: `Stock reserved for ${order.orderNumber}`,
        body: `Inventory reserved at ${unit.name}.`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async startProcessing(req: any, orderId: string) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'manufacturer_only', 'Manufacturer access required.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (order.status !== 'reserved') {
      throwApiError(409, 'invalid_order_state', `Cannot start processing from status ${order.status}.`);
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['reserved']);
      await tx.order.update({ where: { id: order.id }, data: { status: 'processing' } });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'reserved',
          toStatus: 'processing',
          actorUserId: user.id,
        },
      });
      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async dispatchOrder(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'manufacturer_only', 'Manufacturer access required.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (order.status !== 'processing') {
      throwApiError(409, 'invalid_order_state', `Order must be processing before dispatch (current: ${order.status}).`);
    }

    if (user.role === 'manufacturer_staff' && !order.delivery) {
      throwApiError(
        403,
        'owner_only',
        'Manufacturer owner must select delivery mode and booking details before staff can dispatch.',
      );
    }

    const mode = String(input?.mode ?? order.delivery?.mode ?? '') as DeliveryMode;
    if (!['manufacturer_managed', 'retailer_pickup', 'third_party'].includes(mode)) {
      throwApiError(400, 'validation_failed', 'mode must be manufacturer_managed, retailer_pickup, or third_party.');
    }

    const adapter = this.deliveryProviders.getAdapter(mode);
    const preparedDelivery = adapter.prepareBooking(
      {
        mode,
        providerKey: input?.providerKey,
        personnelName: input?.personnelName,
        personnelPhone: input?.personnelPhone,
        partnerName: input?.partnerName,
        bookingReference: input?.bookingReference,
        trackingReference: input?.trackingReference,
        pickupNotes: input?.pickupNotes,
      },
      order.orderNumber,
    );

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['processing']);
      const existingDelivery = await tx.delivery.findUnique({ where: { orderId: order.id }, select: { id: true } });
      if (existingDelivery) {
        throwApiError(409, 'invalid_order_state', 'Delivery has already been created for this order.');
      }

      const activeReservations = await tx.stockReservation.findMany({
        where: { orderId: order.id, status: 'active' },
      });

      const batchIds = Array.from(new Set(activeReservations.map((r) => r.batchId))).sort();
      if (batchIds.length > 0) {
        await tx.$queryRaw`
          SELECT "id" FROM "InventoryBatch" WHERE "id" = ANY(${batchIds}::text[]) ORDER BY "id" ASC FOR UPDATE
        `;
      }

      const consumeByBatch = new Map<string, number>();
      for (const res of activeReservations) {
        consumeByBatch.set(res.batchId, (consumeByBatch.get(res.batchId) ?? 0) + res.quantity);
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: 'active' },
        data: { status: 'consumed' },
      });

      for (const [batchId, qty] of consumeByBatch.entries()) {
        await tx.inventoryBatch.update({
          where: { id: batchId },
          data: {
            quantityOnHand: { decrement: qty },
            quantityReserved: { decrement: qty },
          },
        });
        await tx.stockMovement.create({
          data: {
            batchId,
            movementType: 'dispatch_deduction',
            onHandDelta: -qty,
            reservedDelta: -qty,
            reason: `Dispatched order ${order.orderNumber}`,
            actorUserId: user.id,
            orderId: order.id,
          },
        });
      }

      const delivery = await tx.delivery.create({
        data: {
          orderId: order.id,
          mode: preparedDelivery.mode,
          providerKey: preparedDelivery.providerKey,
          status: 'assigned',
          personnelName: preparedDelivery.personnelName,
          personnelPhone: preparedDelivery.personnelPhone,
          partnerName: preparedDelivery.partnerName,
          bookingReference: preparedDelivery.bookingReference,
          trackingReference: preparedDelivery.trackingReference,
          pickupNotes: preparedDelivery.pickupNotes,
          metadata: preparedDelivery.metadata,
          events: {
            create: {
              fromStatus: null,
              toStatus: 'assigned',
              note: `Dispatched via ${adapter.descriptor.displayName}${preparedDelivery.partnerName ? ` (${preparedDelivery.partnerName})` : ''}`,
              actorUserId: user.id,
            },
          },
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'dispatched' },
      });

      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'processing',
          toStatus: 'dispatched',
          reason: `Delivery ${delivery.mode} assigned`,
          actorUserId: user.id,
        },
      });

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'order_dispatched',
        title: `Order ${order.orderNumber} dispatched`,
        body: `Dispatched via ${adapter.descriptor.displayName}.`,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async completeOrder(req: any, orderId: string) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'manufacturer_only', 'Manufacturer access required.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (order.status !== 'dispatched') {
      throwApiError(409, 'invalid_order_state', `Only dispatched orders can be completed (current: ${order.status}).`);
    }
    if (!order.delivery || order.delivery.status !== 'delivered') {
      throwApiError(409, 'delivery_not_delivered', 'Delivery status must be delivered before completing the order.');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['dispatched']);
      await tx.order.update({ where: { id: order.id }, data: { status: 'completed' } });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'dispatched',
          toStatus: 'completed',
          actorUserId: user.id,
        },
      });
      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async recordException(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'manufacturer_only', 'Manufacturer access required.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (!['reserved', 'processing', 'dispatched'].includes(order.status)) {
      throwApiError(409, 'invalid_order_state', `Cannot mark exception from status ${order.status}.`);
    }

    const reason = String(input?.reason ?? '').trim();
    if (!isNonEmptyString(reason, 3, 500)) {
      throwApiError(400, 'validation_failed', 'Exception reason (3-500 characters) is required.');
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrderForTransition(tx, order.id, ['reserved', 'processing', 'dispatched']);

      await this.releaseActiveReservations(
        tx,
        order.id,
        user.id,
        `Released on exception for order ${order.orderNumber}: ${reason}`,
      );

      await tx.invoice.updateMany({
        where: { orderId: order.id, status: 'issued' },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });

      await this.voidUnsettledPayment(tx, order.id, user.id, `Voided on order exception: ${reason}`);

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'exception', exceptionReason: reason },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: locked.status,
          toStatus: 'exception',
          reason,
          actorUserId: user.id,
        },
      });
      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async cancelOrder(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only the retailer can cancel a submitted order directly.');
    }
    if (order.status !== 'submitted') {
      throwApiError(409, 'invalid_order_state', 'Only submitted orders can be cancelled immediately; request cancellation instead.');
    }

    const reason = input?.reason ? String(input.reason).trim() : 'Cancelled by retailer before manufacturer acceptance.';

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrderForTransition(tx, order.id, ['submitted']);
      await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled' } });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: 'submitted',
          toStatus: 'cancelled',
          reason,
          actorUserId: user.id,
        },
      });
      await this.voidUnsettledPayment(tx, order.id, user.id, `Voided on retailer cancellation: ${reason}`);
      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async requestCancellation(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'retailer_only', 'Only the retailer can request cancellation.');
    }
    if (!['accepted', 'reserved', 'processing', 'dispatched'].includes(order.status)) {
      throwApiError(409, 'invalid_order_state', `Cannot request cancellation in status ${order.status}.`);
    }

    const reason = String(input?.reason ?? '').trim();
    if (!isNonEmptyString(reason, 3, 500)) {
      throwApiError(400, 'validation_failed', 'Cancellation request reason (3-500 characters) is required.');
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrderForTransition(tx, order.id, [
        'accepted',
        'reserved',
        'processing',
        'dispatched',
      ]);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'cancellation_requested',
          statusBeforeCancellation: locked.status,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: locked.status,
          toStatus: 'cancellation_requested',
          reason,
          actorUserId: user.id,
        },
      });
      await this.accessService.notifyBusinessOwners(tx, order.manufacturerBusinessId, {
        type: 'cancellation_requested',
        title: `Cancellation requested for ${order.orderNumber}`,
        body: `Reason: ${reason}`,
        entityType: 'order',
        entityId: order.id,
      });
      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }

  async decideCancellation(req: any, orderId: string, input: any) {
    const { user, order } = await this.getScopedOrder(req, orderId);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only the manufacturer owner can approve or refuse cancellation.');
    }
    await this.assertManufacturerNotSuspended(order.manufacturerBusinessId, 'inflight');

    if (order.status !== 'cancellation_requested') {
      throwApiError(409, 'invalid_order_state', 'Order does not have an active cancellation request.');
    }

    const approved = Boolean(input?.approved);
    const reason = String(input?.reason ?? '').trim();
    if (!isNonEmptyString(reason, 3, 500)) {
      throwApiError(400, 'validation_failed', 'Decision reason (3-500 characters) is required.');
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockOrderForTransition(tx, order.id, ['cancellation_requested']);
      if (!approved) {
        const restoredStatus = locked.statusBeforeCancellation ?? order.statusBeforeCancellation ?? 'accepted';
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: restoredStatus,
            statusBeforeCancellation: null,
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            fromStatus: 'cancellation_requested',
            toStatus: restoredStatus,
            reason: `Cancellation refused: ${reason}`,
            actorUserId: user.id,
          },
        });
      } else {
        // Release active reservations if order had not been dispatched yet
        await this.releaseActiveReservations(
          tx,
          order.id,
          user.id,
          `Released on approved cancellation of ${order.orderNumber}`,
        );

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'cancelled',
            statusBeforeCancellation: null,
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            fromStatus: 'cancellation_requested',
            toStatus: 'cancelled',
            reason: `Cancellation approved: ${reason}`,
            actorUserId: user.id,
          },
        });

        await tx.invoice.updateMany({
          where: { orderId: order.id, status: 'issued' },
          data: { status: 'cancelled', cancelledAt: new Date() },
        });

        await this.voidUnsettledPayment(tx, order.id, user.id, `Voided on cancellation: ${reason}`);
      }

      await this.accessService.notifyBusinessOwners(tx, order.retailerBusinessId, {
        type: 'cancellation_decided',
        title: `Cancellation ${approved ? 'approved' : 'refused'} for ${order.orderNumber}`,
        body: reason,
        entityType: 'order',
        entityId: order.id,
      });

      return tx.order.findUnique({ where: { id: order.id }, include: this.orderInclude() });
    });
  }
}
