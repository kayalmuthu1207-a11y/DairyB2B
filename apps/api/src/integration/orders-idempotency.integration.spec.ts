import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMarketplaceFixture, makeAuthReq } from './fixtures.helper.js';
import {
  assertIsolatedQaDatabase,
  cleanupQaRecords,
  createCleanupTracker,
  createQaPrismaService,
  createQaServices,
  getApplicationRowCounts,
} from './test-db.helper.js';

describe('Integration: Order creation idempotency and concurrency (dairylink_test)', () => {
  const prisma = createQaPrismaService();
  const { authService, ordersService, paymentsService } = createQaServices(prisma);
  const tracker = createCleanupTracker();

  beforeAll(async () => {
    await prisma.$connect();
    await assertIsolatedQaDatabase(prisma);
    expect(await getApplicationRowCounts(prisma)).toEqual({});
  });

  beforeEach(async () => {
    await assertIsolatedQaDatabase(prisma);
  });

  afterEach(async () => {
    await cleanupQaRecords(prisma, tracker);
    tracker.userIds.length = 0;
    tracker.businessIds.length = 0;
    tracker.addressIds.length = 0;
    tracker.categoryIds.length = 0;
    expect(await getApplicationRowCounts(prisma)).toEqual({});
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates exactly one order under concurrent same-key requests and rejects mismatched payload reuse', async () => {
    const fx = await createMarketplaceFixture(prisma, authService, tracker);

    await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'IDEMP-BATCH-1',
        quantityOnHand: 20,
        quantityReserved: 0,
      },
    });

    await ordersService.replaceCart(makeAuthReq(fx.retailerOwnerToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 3 }],
    });

    const idempotencyKey = `idem-key-${fx.tag}`;
    const payload = {
      paymentMethod: 'pay_on_delivery',
      retailerBranchId: fx.retailerBranchId,
    };

    const concurrentOrders = await Promise.all([
      ordersService.createOrder(makeAuthReq(fx.retailerOwnerToken), idempotencyKey, payload),
      ordersService.createOrder(makeAuthReq(fx.retailerOwnerToken), idempotencyKey, payload),
      ordersService.createOrder(makeAuthReq(fx.retailerOwnerToken), idempotencyKey, payload),
    ]);

    const orderIds = new Set(concurrentOrders.map((o) => o?.id));
    expect(orderIds.size).toBe(1);
    const createdOrderId = concurrentOrders[0]!.id;

    const orderCount = await prisma.order.count({
      where: { retailerBusinessId: fx.retailerBusinessId },
    });
    expect(orderCount).toBe(1);

    // Sequential retry with same idempotency key returns original order even after cart was cleared
    const sequentialRetry = await ordersService.createOrder(
      makeAuthReq(fx.retailerOwnerToken),
      idempotencyKey,
      payload,
    );
    expect(sequentialRetry?.id).toBe(createdOrderId);
    expect(sequentialRetry?.orderNumber).toBe(concurrentOrders[0]?.orderNumber);

    // Reusing the same idempotency key with a different payload throws 409 idempotency_conflict
    await expect(
      ordersService.createOrder(makeAuthReq(fx.retailerOwnerToken), idempotencyKey, {
        paymentMethod: 'prepaid',
        retailerBranchId: fx.retailerBranchId,
      }),
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  it('refunds a recorded simulated prepaid payment when a submitted order is cancelled', async () => {
    const fx = await createMarketplaceFixture(prisma, authService, tracker);
    const req = makeAuthReq(fx.retailerOwnerToken);
    await ordersService.replaceCart(req, {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 3 }],
    });
    const payload = { paymentMethod: 'prepaid', retailerBranchId: fx.retailerBranchId };
    const key = `refund-key-${fx.tag}`;
    const order = await ordersService.createOrder(req, key, payload);
    await paymentsService.recordPrepaidPayment(req, order!.id, {});
    await ordersService.cancelOrder(req, order!.id, {});
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { orderId: order!.id },
      include: { transactions: true },
    });
    expect(payment.status).toBe('refunded');
    expect(payment.transactions.map((t) => t.type).sort()).toEqual(['record', 'refund']);
    await ordersService.replaceCart(req, {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 4 }],
    });
    await expect(ordersService.createOrder(req, key, payload)).rejects.toMatchObject({ status: 409 });
  });
});
