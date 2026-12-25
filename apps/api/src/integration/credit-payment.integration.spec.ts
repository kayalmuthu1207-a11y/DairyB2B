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

describe('Integration: Credit limit and payment settlement concurrency (dairylink_test)', () => {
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

  it('enforces creditLimitPaise across concurrent credit checkouts and prevents duplicate payment settlement', async () => {
    const fx = await createMarketplaceFixture(prisma, authService, tracker, {
      unitPricePaise: 10000,
    });

    await prisma.inventoryBatch.create({
      data: {
        variantId: fx.variantId,
        productionUnitId: fx.productionUnitId,
        lotCode: 'CREDIT-BATCH-1',
        quantityOnHand: 20,
        quantityReserved: 0,
      },
    });

    const creditApproval = await paymentsService.createCreditApproval(
      makeAuthReq(fx.manufacturerOwnerToken),
      {
        retailerBusinessId: fx.retailerBusinessId,
        termsText: 'Net 14 QA integration credit terms',
        creditLimitPaise: 15000,
        paymentTermDays: 14,
      },
    );
    expect(creditApproval.creditLimitPaise).toBe(15000);

    await ordersService.replaceCart(makeAuthReq(fx.retailerOwnerToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 1 }],
    });
    await ordersService.replaceCart(makeAuthReq(fx.retailerStaffToken), {
      manufacturerBusinessId: fx.manufacturerBusinessId,
      retailerBranchId: fx.retailerBranchId,
      items: [{ variantId: fx.variantId, quantity: 1 }],
    });

    // Each checkout costs 10,000 paise against a 15,000 paise credit limit -> only one may succeed
    const checkoutResults = await Promise.allSettled([
      ordersService.createOrder(makeAuthReq(fx.retailerOwnerToken), `credit-owner-${fx.tag}`, {
        paymentMethod: 'business_credit',
        retailerBranchId: fx.retailerBranchId,
      }),
      ordersService.createOrder(makeAuthReq(fx.retailerStaffToken), `credit-staff-${fx.tag}`, {
        paymentMethod: 'business_credit',
        retailerBranchId: fx.retailerBranchId,
      }),
    ]);

    const creditSucceeded = checkoutResults.filter((r) => r.status === 'fulfilled');
    const creditRejected = checkoutResults.filter((r) => r.status === 'rejected');

    expect(creditSucceeded).toHaveLength(1);
    expect(creditRejected).toHaveLength(1);

    const rejectedErr = (creditRejected[0] as PromiseRejectedResult).reason as {
      getResponse?: () => { error?: { code?: string } };
    };
    expect(rejectedErr.getResponse?.().error?.code).toBe('credit_limit_exceeded');

    const createdOrder = (creditSucceeded[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof ordersService.createOrder>>>).value!;
    expect(createdOrder.totalPaise).toBe(10000);

    const creditRows = await paymentsService.listCreditApprovals(makeAuthReq(fx.manufacturerOwnerToken));
    expect(creditRows).toHaveLength(1);
    expect(creditRows[0].outstandingPaise).toBe(10000);

    // Concurrent settlement calls against the same on_credit payment: only one may settle
    const settleResults = await Promise.allSettled([
      paymentsService.settlePayment(makeAuthReq(fx.manufacturerOwnerToken), createdOrder.id, {
        note: 'Concurrent settle attempt 1',
      }),
      paymentsService.settlePayment(makeAuthReq(fx.manufacturerOwnerToken), createdOrder.id, {
        note: 'Concurrent settle attempt 2',
      }),
      paymentsService.settlePayment(makeAuthReq(fx.manufacturerOwnerToken), createdOrder.id, {
        note: 'Concurrent settle attempt 3',
      }),
    ]);

    const settleSucceeded = settleResults.filter((r) => r.status === 'fulfilled');
    const settleRejected = settleResults.filter((r) => r.status === 'rejected');

    expect(settleSucceeded).toHaveLength(1);
    expect(settleRejected).toHaveLength(2);

    for (const rej of settleRejected) {
      const err = (rej as PromiseRejectedResult).reason as {
        getResponse?: () => { error?: { code?: string } };
      };
      expect(err.getResponse?.().error?.code).toBe('invalid_payment_state');
    }

    const settleTxCount = await prisma.paymentTransaction.count({
      where: {
        payment: { orderId: createdOrder.id },
        type: 'settle',
      },
    });
    expect(settleTxCount).toBe(1);

    const creditRowsAfterSettle = await paymentsService.listCreditApprovals(
      makeAuthReq(fx.manufacturerOwnerToken),
    );
    expect(creditRowsAfterSettle[0].outstandingPaise).toBe(0);
  });
});
