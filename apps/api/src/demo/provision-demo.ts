import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEnvironment } from '../config/env.validation.js';

const DEMO_MFG_LEGAL_NAME = 'Sunrise Demo Dairy Foods Pvt Ltd';
const DEMO_MFG_DISPLAY_NAME = 'Sunrise Demo Dairy';
const DEMO_RET_LEGAL_NAME = 'Valley Demo Grocers LLP';
const DEMO_RET_DISPLAY_NAME = 'Valley Demo Grocers';

function loadRootEnvIfUnset() {
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) {
      continue;
    }
    const content = readFileSync(filePath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) {
        continue;
      }
      const key = match[1];
      if (process.env[key] === undefined) {
        process.env[key] = match[2].trim().replace(/^["']|["']$/g, '');
      }
    }
    break;
  }
}

function daysFromToday(days: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}

async function ensureDemoOwnerAndBusiness(
  prisma: PrismaClient,
  input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone: string;
    role: 'manufacturer_owner' | 'retailer_owner';
    businessType: 'manufacturer' | 'retailer';
    legalName: string;
    displayName: string;
    businessEmail: string;
    businessPhone: string;
    submittedDetails: string;
    gstin: string;
    fssaiNumber: string;
    address: { line1: string; city: string; state: string; postalCode: string };
  },
) {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    include: { business: true },
  });

  if (existingUser) {
    if (existingUser.role === 'platform_admin') {
      throw new Error(`Safety abort: ${input.email} belongs to a platform_admin user.`);
    }
    if (existingUser.business && existingUser.business.legalName !== input.legalName) {
      throw new Error(
        `Safety abort: ${input.email} is already linked to a non-demo business (${existingUser.business.legalName}).`,
      );
    }
  }

  let business = await prisma.business.findFirst({
    where: { legalName: input.legalName, type: input.businessType },
  });

  const now = new Date();
  const owner = existingUser
    ? await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          passwordHash: input.passwordHash,
          fullName: input.fullName,
          phone: input.phone,
          role: input.role,
          status: 'active',
          mustChangePassword: false,
          emailVerifiedAt: existingUser.emailVerifiedAt ?? now,
        },
      })
    : await prisma.user.create({
        data: {
          email: input.email,
          passwordHash: input.passwordHash,
          fullName: input.fullName,
          phone: input.phone,
          role: input.role,
          businessId: null,
          status: 'active',
          mustChangePassword: false,
          emailVerifiedAt: now,
        },
      });

  if (!business) {
    const address = await prisma.address.create({
      data: { ...input.address, country: 'IN' },
    });
    business = await prisma.business.create({
      data: {
        type: input.businessType,
        legalName: input.legalName,
        displayName: input.displayName,
        email: input.businessEmail,
        phone: input.businessPhone,
        status: 'approved',
        registeredAddressId: address.id,
        submittedDetails: input.submittedDetails,
        gstin: input.gstin,
        fssaiNumber: input.fssaiNumber,
        expiryAlertLeadDays: input.businessType === 'manufacturer' ? 7 : null,
        reviewNote: 'Provisioned fictional read-only demo business.',
        reviewedAt: now,
        createdByUserId: owner.id,
      },
    });
  }

  if (owner.businessId !== business.id) {
    await prisma.user.update({
      where: { id: owner.id },
      data: { businessId: business.id },
    });
  }

  return { owner, business };
}

export async function provisionDemoAccounts() {
  loadRootEnvIfUnset();
  const env = validateEnvironment();

  if (!env.demo.enabled) {
    throw new Error(
      'DEMO_LOGIN_ENABLED must be set to "true" with valid DEMO_MANUFACTURER_* and DEMO_RETAILER_* variables before provisioning demo accounts.',
    );
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: env.databaseUrl } },
  });

  try {
    const [mfgPasswordHash, retPasswordHash] = await Promise.all([
      argon2.hash(env.demo.manufacturerPassword),
      argon2.hash(env.demo.retailerPassword),
    ]);

    const catMilk = await prisma.productCategory.upsert({
      where: { slug: 'milk' },
      update: {},
      create: { name: 'Milk', slug: 'milk', tracksBatches: true, tracksExpiry: true },
    });

    const catPaneer = await prisma.productCategory.upsert({
      where: { slug: 'paneer' },
      update: {},
      create: { name: 'Paneer', slug: 'paneer', tracksBatches: true, tracksExpiry: true },
    });

    const mfg = await ensureDemoOwnerAndBusiness(prisma, {
      email: env.demo.manufacturerEmail,
      passwordHash: mfgPasswordHash,
      fullName: 'Aarav Demo (Manufacturer)',
      phone: '+91-90000-11101',
      role: 'manufacturer_owner',
      businessType: 'manufacturer',
      legalName: DEMO_MFG_LEGAL_NAME,
      displayName: DEMO_MFG_DISPLAY_NAME,
      businessEmail: 'demo-sunrise@dairylink.example',
      businessPhone: '+91-2692-000101',
      submittedDetails: 'Fictional read-only dairy manufacturer showcase profile.',
      gstin: '24AAACD1111A1Z5',
      fssaiNumber: '10026000000101',
      address: { line1: '10 Fictional Creamery Lane', city: 'Anand', state: 'Gujarat', postalCode: '388001' },
    });

    await prisma.manufacturerDeliverySetting.upsert({
      where: { businessId: mfg.business.id },
      update: {},
      create: {
        businessId: mfg.business.id,
        chargePaise: 5000,
        minimumOrderPaise: 100000,
        conditionsNote: 'Fictional demo chilled-van dispatch setting (read-only preview).',
      },
    });

    let mfgUnit = await prisma.productionUnit.findUnique({
      where: {
        businessId_name: {
          businessId: mfg.business.id,
          name: 'Sunrise Anand Demo Unit',
        },
      },
    });

    if (!mfgUnit) {
      const unitAddr = await prisma.address.create({
        data: { line1: '10 Fictional Creamery Lane', city: 'Anand', state: 'Gujarat', postalCode: '388001', country: 'IN' },
      });
      mfgUnit = await prisma.productionUnit.create({
        data: {
          businessId: mfg.business.id,
          name: 'Sunrise Anand Demo Unit',
          addressId: unitAddr.id,
          contactName: 'Aarav Demo',
          contactPhone: '+91-90000-11101',
          status: 'active',
        },
      });
    }

    const demoMilkVariant = await (async () => {
      const existingVariant = await prisma.productVariant.findUnique({
        where: { businessId_sku: { businessId: mfg.business.id, sku: 'DEMO-MILK-1L' } },
      });
      if (existingVariant) {
        return existingVariant;
      }

      const product = await prisma.product.create({
        data: {
          businessId: mfg.business.id,
          categoryId: catMilk.id,
          brandName: DEMO_MFG_DISPLAY_NAME,
          name: 'Fictional Toned Milk Crate',
          description: 'Fictional wholesale dairy preview item for read-only demonstrations.',
          imageUrl: '/assets/products/milko-toned-milk.jpg',
          ingredients: 'Pasteurized standardized milk',
          allergenInfo: 'Contains Milk',
          storageNotes: 'Keep chilled below 4°C.',
          shelfLifeNotes: '48 hours chilled',
          status: 'published',
        },
      });

      const variant = await prisma.productVariant.create({
        data: {
          productId: product.id,
          businessId: mfg.business.id,
          sku: 'DEMO-MILK-1L',
          displayName: '1 L Pouch (12-pack Crate)',
          packageDescription: 'Fictional 12 × 1 L insulated crate',
          packageSizeText: '12 × 1 L',
          saleUnit: 'crate',
          moq: 10,
          quantityIncrement: 5,
          imageUrl: '/assets/products/milko-toned-milk.jpg',
          status: 'active',
        },
      });

      await prisma.priceTier.createMany({
        data: [
          { variantId: variant.id, minQuantity: 10, unitPricePaise: 58000 },
          { variantId: variant.id, minQuantity: 50, unitPricePaise: 54000 },
        ],
      });

      await prisma.variantUnitAvailability.create({
        data: { variantId: variant.id, productionUnitId: mfgUnit.id, isAvailable: true },
      });

      const batch = await prisma.inventoryBatch.create({
        data: {
          variantId: variant.id,
          productionUnitId: mfgUnit.id,
          lotCode: 'DEMO-MLK-01',
          manufacturingDate: daysFromToday(-1),
          expiryDate: daysFromToday(2),
          quantityOnHand: 250,
          quantityReserved: 0,
        },
      });

      await prisma.stockMovement.create({
        data: {
          batchId: batch.id,
          movementType: 'receipt',
          onHandDelta: 250,
          reservedDelta: 0,
          reason: 'Initial fictional demo inventory batch',
          actorUserId: mfg.owner.id,
        },
      });

      return variant;
    })();

    const existingPaneerVariant = await prisma.productVariant.findUnique({
      where: { businessId_sku: { businessId: mfg.business.id, sku: 'DEMO-PAN-500' } },
    });
    if (!existingPaneerVariant) {
      const paneerProduct = await prisma.product.create({
        data: {
          businessId: mfg.business.id,
          categoryId: catPaneer.id,
          brandName: DEMO_MFG_DISPLAY_NAME,
          name: 'Fictional Malai Paneer Block',
          description: 'Fictional vacuum-packed paneer showcase SKU for read-only previews.',
          imageUrl: '/assets/products/milko-malai-paneer.jpg',
          ingredients: 'Pasteurized buffalo milk, citric acid',
          allergenInfo: 'Contains Milk',
          storageNotes: 'Store chilled at 2°C to 4°C.',
          shelfLifeNotes: '12 days sealed',
          status: 'published',
        },
      });

      const paneerVariant = await prisma.productVariant.create({
        data: {
          productId: paneerProduct.id,
          businessId: mfg.business.id,
          sku: 'DEMO-PAN-500',
          displayName: '500 g Block',
          packageDescription: 'Fictional 500 g vacuum pack',
          packageSizeText: '500 g',
          saleUnit: 'pack',
          moq: 10,
          imageUrl: '/assets/products/milko-malai-paneer.jpg',
          status: 'active',
        },
      });

      await prisma.priceTier.create({
        data: { variantId: paneerVariant.id, minQuantity: 10, unitPricePaise: 18500 },
      });
      await prisma.variantUnitAvailability.create({
        data: { variantId: paneerVariant.id, productionUnitId: mfgUnit.id, isAvailable: true },
      });
      const paneerBatch = await prisma.inventoryBatch.create({
        data: {
          variantId: paneerVariant.id,
          productionUnitId: mfgUnit.id,
          lotCode: 'DEMO-PNR-01',
          manufacturingDate: daysFromToday(-1),
          expiryDate: daysFromToday(10),
          quantityOnHand: 120,
          quantityReserved: 0,
        },
      });
      await prisma.stockMovement.create({
        data: {
          batchId: paneerBatch.id,
          movementType: 'receipt',
          onHandDelta: 120,
          reservedDelta: 0,
          reason: 'Initial fictional demo paneer batch',
          actorUserId: mfg.owner.id,
        },
      });
    }

    const ret = await ensureDemoOwnerAndBusiness(prisma, {
      email: env.demo.retailerEmail,
      passwordHash: retPasswordHash,
      fullName: 'Meera Demo (Retailer)',
      phone: '+91-90000-22201',
      role: 'retailer_owner',
      businessType: 'retailer',
      legalName: DEMO_RET_LEGAL_NAME,
      displayName: DEMO_RET_DISPLAY_NAME,
      businessEmail: 'demo-valley@dairylink.example',
      businessPhone: '+91-80-000202',
      submittedDetails: 'Fictional read-only dairy retailer showcase profile.',
      gstin: '29AAACD2222B1Z8',
      fssaiNumber: '20026000000202',
      address: { line1: '24 Fictional Market Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560038' },
    });

    let retBranch = await prisma.retailerBranch.findUnique({
      where: {
        businessId_name: {
          businessId: ret.business.id,
          name: 'Valley Indiranagar Demo Store',
        },
      },
    });

    if (!retBranch) {
      const branchAddr = await prisma.address.create({
        data: { line1: '24 Fictional Market Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560038', country: 'IN' },
      });
      retBranch = await prisma.retailerBranch.create({
        data: {
          businessId: ret.business.id,
          name: 'Valley Indiranagar Demo Store',
          addressId: branchAddr.id,
          contactName: 'Meera Demo',
          contactPhone: '+91-90000-22201',
          status: 'active',
        },
      });
    }

    await prisma.creditApproval.upsert({
      where: {
        manufacturerBusinessId_retailerBusinessId: {
          manufacturerBusinessId: mfg.business.id,
          retailerBusinessId: ret.business.id,
        },
      },
      update: {},
      create: {
        manufacturerBusinessId: mfg.business.id,
        retailerBusinessId: ret.business.id,
        status: 'approved',
        termsText: 'Fictional 14-day demo credit showcase.',
        creditLimitPaise: 2500000,
        paymentTermDays: 14,
        approvedByUserId: mfg.owner.id,
      },
    });

    const existingDemoOrder = await prisma.order.findUnique({
      where: { orderNumber: 'DEMO-0001' },
    });

    if (!existingDemoOrder) {
      const qty = 10;
      const unitPrice = 58000;
      const subtotal = qty * unitPrice;
      const deliveryCharge = 5000;

      await prisma.order.create({
        data: {
          orderNumber: 'DEMO-0001',
          retailerBusinessId: ret.business.id,
          retailerBranchId: retBranch.id,
          manufacturerBusinessId: mfg.business.id,
          placedByUserId: ret.owner.id,
          status: 'submitted',
          subtotalPaise: subtotal,
          deliveryChargePaise: deliveryCharge,
          deliveryConditionsSnapshot: 'Fictional demo chilled-van dispatch setting (read-only preview).',
          minimumOrderPaiseSnapshot: 100000,
          taxPaise: null,
          totalPaise: subtotal + deliveryCharge,
          currency: 'INR',
          items: {
            create: {
              variantId: demoMilkVariant.id,
              productName: `${DEMO_MFG_DISPLAY_NAME} — Fictional Toned Milk Crate`,
              variantName: demoMilkVariant.displayName,
              sku: demoMilkVariant.sku,
              packageDescription: demoMilkVariant.packageDescription,
              saleUnit: demoMilkVariant.saleUnit,
              quantity: qty,
              unitPricePaise: unitPrice,
              tierMinQuantity: 10,
              lineTotalPaise: subtotal,
            },
          },
          statusEvents: {
            create: {
              fromStatus: null,
              toStatus: 'submitted',
              actorUserId: ret.owner.id,
            },
          },
          payment: {
            create: {
              method: 'pay_on_delivery',
              status: 'due_on_delivery',
              amountPaise: subtotal + deliveryCharge,
              simulated: true,
            },
          },
        },
      });
    }

    console.log('Fictional demo accounts and showcase data provisioned cleanly.');
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  provisionDemoAccounts().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Demo provisioning aborted: ${message}`);
    process.exit(1);
  });
}
