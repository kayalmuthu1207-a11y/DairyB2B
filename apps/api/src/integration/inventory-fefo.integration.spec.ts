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

function utcDaysOffset(days: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}

describe('Integration: Inventory FEFO allocation and concurrency (dairylink_test)', () => {
  const prisma = createQaPrismaService();
  const { authService, ordersService } = createQaServices(prisma);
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

  it('allocates earliest unexpired batch first, skips expired batches, and places null-expiry batches last', async () => {
    const fx = await createMarketplaceFixture(prisma, authService, tracker);

    const expiredBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'LOT-EXPIRED',
        expiryDate: utcDaysOffset(-1),
        quantityOnHand: 10,
        quantityReserved: 0,
      },
    });
    const soonBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'LOT-SOON',
        expiryDate: utcDaysOffset(2),
        quantityOnHand: 4,
        quantityReserved: 0,
      },
    });
    const laterBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'LOT-LATER',
        expiryDate: utcDaysOffset(10),
        quantityOnHand: 5,
        quantityReserved: 0,
      },
    });
    const noExpiryBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'LOT-NOEXP',
        expiryDate: null,
        quantityOnHand: 6,
        quantityReserved: 0,
      },
    });

    await ordersService.replaceCart(makeAuthReq(fx.retailerOwnerToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 11 }],
    });

    const createdOrder = await ordersService.createOrder(
      makeAuthReq(fx.retailerOwnerToken),
      `fefo-seq-${fx.tag}`,
      {
        paymentMethod: 'pay_on_delivery',
        retailerBranchId: fx.retailerBranchId,
      },
    );
    expect(createdOrder).toBeTruthy();

    await ordersService.acceptOrder(makeAuthReq(fx.manufacturerOwnerToken), createdOrder!.id);
    const allocatedOrder = await ordersService.allocateOrder(
      makeAuthReq(fx.manufacturerOwnerToken),
      createdOrder!.id,
      { productionUnitId: fx.productionUnitId },
    );
    expect(allocatedOrder?.status).toBe('reserved');

    const batchesAfter = await prisma.inventoryBatch.findMany({
      where: {
        id: { in: [expiredBatch.id, soonBatch.id, laterBatch.id, noExpiryBatch.id] },
      },
    });
    const byId = new Map(batchesAfter.map((b) => [b.id, b]));

    expect(byId.get(expiredBatch.id)?.quantityReserved).toBe(0);
    expect(byId.get(soonBatch.id)?.quantityReserved).toBe(4);
    expect(byId.get(laterBatch.id)?.quantityReserved).toBe(5);
    expect(byId.get(noExpiryBatch.id)?.quantityReserved).toBe(2);

    for (const batch of batchesAfter) {
      expect(batch.quantityReserved).toBeLessThanOrEqual(batch.quantityOnHand);
      expect(batch.quantityOnHand - batch.quantityReserved).toBeGreaterThanOrEqual(0);
    }
  });

  it('prevents over-reservation and negative stock across concurrent FEFO allocations', async () => {
    const fx = await createMarketplaceFixture(prisma, authService, tracker);

    const earlyBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'CONC-EARLY',
        expiryDate: utcDaysOffset(3),
        quantityOnHand: 3,
        quantityReserved: 0,
      },
    });
    const secondBatch = await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'CONC-SECOND',
        expiryDate: utcDaysOffset(7),
        quantityOnHand: 4,
        quantityReserved: 0,
      },
    });

    await ordersService.replaceCart(makeAuthReq(fx.retailerOwnerToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 5 }],
    });
    const order1 = await ordersService.createOrder(
      makeAuthReq(fx.retailerOwnerToken),
      `fefo-conc-1-${fx.tag}`,
      { paymentMethod: 'pay_on_delivery', retailerBranchId: fx.retailerBranchId },
    );

    await ordersService.replaceCart(makeAuthReq(fx.retailerStaffToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 5 }],
    });
    const order2 = await ordersService.createOrder(
      makeAuthReq(fx.retailerStaffToken),
      `fefo-conc-2-${fx.tag}`,
      { paymentMethod: 'pay_on_delivery', retailerBranchId: fx.retailerBranchId },
    );

    await ordersService.acceptOrder(makeAuthReq(fx.manufacturerOwnerToken), order1!.id);
    await ordersService.acceptOrder(makeAuthReq(fx.manufacturerOwnerToken), order2!.id);

    const allocationResults = await Promise.allSettled([
      ordersService.allocateOrder(makeAuthReq(fx.manufacturerOwnerToken), order1!.id, {
        productionUnitId: fx.productionUnitId,
      }),
      ordersService.allocateOrder(makeAuthReq(fx.manufacturerOwnerToken), order2!.id, {
        productionUnitId: fx.productionUnitId,
      }),
    ]);

    const fulfilled = allocationResults.filter((r) => r.status === 'fulfilled');
    const rejected = allocationResults.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejectedErr = (rejected[0] as PromiseRejectedResult).reason as {
      getResponse?: () => { error?: { code?: string } };
    };
    expect(rejectedErr.getResponse?.().error?.code).toBe('insufficient_stock');

    const batchesAfter = await prisma.inventoryBatch.findMany({
      where: { id: { in: [earlyBatch.id, secondBatch.id] } },
    });
    const byId = new Map(batchesAfter.map((b) => [b.id, b]));
    expect(byId.get(earlyBatch.id)?.quantityReserved).toBe(3);
    expect(byId.get(secondBatch.id)?.quantityReserved).toBe(2);

    const totalReserved = batchesAfter.reduce((sum, b) => sum + b.quantityReserved, 0);
    expect(totalReserved).toBe(5);
    for (const batch of batchesAfter) {
      expect(batch.quantityOnHand - batch.quantityReserved).toBeGreaterThanOrEqual(0);
    }
  });
});
