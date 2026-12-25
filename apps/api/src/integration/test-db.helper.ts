import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { AuthService } from '../auth/auth.service.js';
import { AccessService } from '../common/access.service.js';
import { DeliveryProviderRegistry } from '../delivery/delivery.provider.js';
import { MailerService } from '../mailer/mailer.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface QaEnvConfig {
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
}

export function loadQaEnvTest(): QaEnvConfig {
  const envTestPath = resolve(process.cwd(), '../../.env.test');
  const parsed: Record<string, string> = {};
  for (const line of readFileSync(envTestPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)=(.*)$/);
    if (match) {
      parsed[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
    }
  }

  const databaseUrl = parsed.DATABASE_URL ?? '';
  if (!databaseUrl || databaseUrl.includes('REPLACE_WITH_DAIRYLINK_TEST_PASSWORD')) {
    throw new Error('.env.test must define a configured DATABASE_URL before running integration tests.');
  }
  const uri = new URL(databaseUrl);
  if (uri.pathname !== '/dairylink_test' || uri.username !== 'dairylink_test') {
    throw new Error('Safety abort: .env.test DATABASE_URL must target dairylink_test as user dairylink_test.');
  }

  const jwtAccessSecret = parsed.JWT_ACCESS_SECRET ?? '';
  const jwtRefreshSecret = parsed.JWT_REFRESH_SECRET ?? '';
  if (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32) {
    throw new Error('.env.test JWT secrets must be at least 32 characters long.');
  }

  return { databaseUrl, jwtAccessSecret, jwtRefreshSecret };
}

export function createQaPrismaService(): PrismaService {
  const qaEnv = loadQaEnvTest();
  process.env.DATABASE_URL = qaEnv.databaseUrl;
  return new PrismaService({
    datasources: {
      db: { url: qaEnv.databaseUrl },
    },
  });
}

export async function assertIsolatedQaDatabase(prisma: PrismaService): Promise<{ db: string; usr: string }> {
  const rows = await prisma.$queryRawUnsafe<Array<{ db: string; usr: string }>>(
    'SELECT current_database() AS db, current_user AS usr',
  );
  const row = rows[0];
  expect(row?.db).toBe('dairylink_test');
  expect(row?.usr).toBe('dairylink_test');
  return row;
}

export function createQaServices(prisma: PrismaService) {
  const qaEnv = loadQaEnvTest();
  const config = new ConfigService({
    DATABASE_URL: qaEnv.databaseUrl,
    JWT_ACCESS_SECRET: qaEnv.jwtAccessSecret,
    JWT_REFRESH_SECRET: qaEnv.jwtRefreshSecret,
    NODE_ENV: 'test',
    COOKIE_SAME_SITE: 'lax',
    MAILER_MODE: 'disabled',
    APP_BASE_URL: 'http://localhost:5173',
  });
  const mailerService = new MailerService(config);
  const authService = new AuthService(prisma, config, mailerService);
  const accessService = new AccessService(prisma, authService);
  const paymentsService = new PaymentsService(prisma, accessService);
  const deliveryProviders = new DeliveryProviderRegistry();
  const ordersService = new OrdersService(prisma, accessService, paymentsService, deliveryProviders);

  return { authService, accessService, mailerService, paymentsService, ordersService };
}

export interface QaCleanupTracker {
  userIds: string[];
  businessIds: string[];
  addressIds: string[];
  categoryIds: string[];
}

export function createCleanupTracker(): QaCleanupTracker {
  return { userIds: [], businessIds: [], addressIds: [], categoryIds: [] };
}

export async function cleanupQaRecords(prisma: PrismaService, tracker: QaCleanupTracker) {
  const { userIds, businessIds, addressIds, categoryIds } = tracker;

  if (businessIds.length > 0 || userIds.length > 0) {
    const orderFilter = {
      OR: [
        ...(businessIds.length > 0
          ? [{ manufacturerBusinessId: { in: businessIds } }, { retailerBusinessId: { in: businessIds } }]
          : []),
        ...(userIds.length > 0 ? [{ placedByUserId: { in: userIds } }] : []),
      ],
    };
    const orders = await prisma.order.findMany({ where: orderFilter, select: { id: true } });
    const orderIds = orders.map((o) => o.id);

    if (orderIds.length > 0) {
      await prisma.complaintEvidence.deleteMany({ where: { complaint: { orderId: { in: orderIds } } } });
      await prisma.complaint.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.deliveryEvent.deleteMany({ where: { delivery: { orderId: { in: orderIds } } } });
      await prisma.delivery.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.paymentTransaction.deleteMany({ where: { payment: { orderId: { in: orderIds } } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.invoice.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.stockReservation.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.stockMovement.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.orderStatusEvent.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.idempotencyKey.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
  }

  if (userIds.length > 0) {
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.cartItem.deleteMany({ where: { cart: { userId: { in: userIds } } } });
    await prisma.cart.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.authActionToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.staffAssignment.deleteMany({ where: { userId: { in: userIds } } });
  }

  if (businessIds.length > 0) {
    await prisma.notification.deleteMany({ where: { user: { businessId: { in: businessIds } } } });
    await prisma.creditApproval.deleteMany({
      where: { OR: [{ manufacturerBusinessId: { in: businessIds } }, { retailerBusinessId: { in: businessIds } }] },
    });
    await prisma.complianceRecord.deleteMany({ where: { businessId: { in: businessIds } } });
    await prisma.manufacturerDeliverySetting.deleteMany({ where: { businessId: { in: businessIds } } });

    const variants = await prisma.productVariant.findMany({
      where: { businessId: { in: businessIds } },
      select: { id: true },
    });
    const variantIds = variants.map((v) => v.id);
    if (variantIds.length > 0) {
      await prisma.stockMovement.deleteMany({ where: { batch: { variantId: { in: variantIds } } } });
      await prisma.inventoryBatch.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.variantUnitAvailability.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.priceTier.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.productVariant.deleteMany({ where: { id: { in: variantIds } } });
    }

    await prisma.product.deleteMany({ where: { businessId: { in: businessIds } } });
    await prisma.productionUnit.deleteMany({ where: { businessId: { in: businessIds } } });
    await prisma.retailerBranch.deleteMany({ where: { businessId: { in: businessIds } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: businessIds } } });
  }

  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { businessId: null } });
  }

  if (businessIds.length > 0) {
    await prisma.business.deleteMany({ where: { id: { in: businessIds } } });
  }

  if (userIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  if (addressIds.length > 0) {
    await prisma.address.deleteMany({ where: { id: { in: addressIds } } });
  }

  if (categoryIds.length > 0) {
    await prisma.productCategory.deleteMany({ where: { id: { in: categoryIds } } });
  }
}

export async function getApplicationRowCounts(prisma: PrismaService): Promise<Record<string, number>> {
  const tables = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename",
  );
  const nonZero: Record<string, number> = {};
  for (const row of tables) {
    const res = await prisma.$queryRawUnsafe<Array<{ c: number }>>(
      `SELECT COUNT(*)::int AS c FROM "public"."${row.tablename}"`,
    );
    if (res[0].c > 0) {
      nonZero[row.tablename] = res[0].c;
    }
  }
  return nonZero;
}
