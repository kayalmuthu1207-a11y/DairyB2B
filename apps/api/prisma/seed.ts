import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import 'dotenv/config';

const prisma = new PrismaClient();

function daysFromToday(days: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}

async function ensureUser(input: {
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string;
  role: 'platform_admin' | 'manufacturer_owner' | 'manufacturer_staff' | 'retailer_owner' | 'retailer_staff';
  businessId?: string | null;
}) {
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        businessId: input.businessId ?? existing.businessId,
        status: 'active',
        mustChangePassword: false,
      },
    });
  }

  return prisma.user.create({
    data: {
      email,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone,
      role: input.role,
      businessId: input.businessId ?? null,
      status: 'active',
      mustChangePassword: false,
    },
  });
}

async function ensureCategory(input: {
  name: string;
  slug: string;
  tracksBatches: boolean;
  tracksExpiry: boolean;
}) {
  return prisma.productCategory.upsert({
    where: { slug: input.slug },
    update: {
      name: input.name,
      tracksBatches: input.tracksBatches,
      tracksExpiry: input.tracksExpiry,
    },
    create: input,
  });
}

async function ensureManufacturer(input: {
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  passwordHash: string;
  legalName: string;
  displayName: string;
  businessEmail: string;
  businessPhone: string;
  submittedDetails: string;
  gstin: string;
  fssaiNumber: string;
  expiryAlertLeadDays: number;
  address: { line1: string; city: string; state: string; postalCode: string };
  deliverySetting: { chargePaise: number; minimumOrderPaise: number | null; conditionsNote: string };
  units: Array<{ name: string; contactName: string; contactPhone: string; line1: string; city: string; state: string; postalCode: string }>;
  compliance: {
    fssaiNumber: string;
    licenceType: 'basic_registration' | 'state_licence' | 'central_licence';
    validFrom: Date;
    expiryDate: Date;
    gstin: string;
    status: 'pending' | 'verified' | 'rejected' | 'expired';
    reviewNotes: string | null;
    documentReference: string;
  };
  adminUserId: string;
}) {
  let owner = await prisma.user.findUnique({ where: { email: input.ownerEmail.toLowerCase() } });
  if (!owner) {
    owner = await prisma.user.create({
      data: {
        email: input.ownerEmail.toLowerCase(),
        passwordHash: input.passwordHash,
        fullName: input.ownerName,
        phone: input.ownerPhone,
        role: 'manufacturer_owner',
        status: 'active',
        mustChangePassword: false,
      },
    });
  }

  let business = owner.businessId
    ? await prisma.business.findUnique({ where: { id: owner.businessId } })
    : await prisma.business.findFirst({ where: { displayName: input.displayName, type: 'manufacturer' } });

  if (!business) {
    const address = await prisma.address.create({
      data: { ...input.address, country: 'IN' },
    });

    business = await prisma.business.create({
      data: {
        type: 'manufacturer',
        legalName: input.legalName,
        displayName: input.displayName,
        email: input.businessEmail,
        phone: input.businessPhone,
        status: 'approved',
        registeredAddressId: address.id,
        submittedDetails: input.submittedDetails,
        gstin: input.gstin,
        fssaiNumber: input.fssaiNumber,
        reviewNote: 'Verified demonstration manufacturer profile.',
        reviewedByUserId: input.adminUserId,
        reviewedAt: new Date(),
        expiryAlertLeadDays: input.expiryAlertLeadDays,
        createdByUserId: owner.id,
      },
    });
  }

  if (owner.businessId !== business.id) {
    await prisma.user.update({ where: { id: owner.id }, data: { businessId: business.id } });
  }

  await prisma.manufacturerDeliverySetting.upsert({
    where: { businessId: business.id },
    update: input.deliverySetting,
    create: {
      businessId: business.id,
      ...input.deliverySetting,
    },
  });

  const createdUnits = [];
  for (const unitInput of input.units) {
    let unit = await prisma.productionUnit.findUnique({
      where: { businessId_name: { businessId: business.id, name: unitInput.name } },
    });
    if (!unit) {
      const addr = await prisma.address.create({
        data: {
          line1: unitInput.line1,
          city: unitInput.city,
          state: unitInput.state,
          postalCode: unitInput.postalCode,
          country: 'IN',
        },
      });
      unit = await prisma.productionUnit.create({
        data: {
          businessId: business.id,
          name: unitInput.name,
          addressId: addr.id,
          contactName: unitInput.contactName,
          contactPhone: unitInput.contactPhone,
          status: 'active',
        },
      });
    }
    createdUnits.push(unit);
  }

  const existingCompliance = await prisma.complianceRecord.findFirst({
    where: { businessId: business.id, fssaiNumber: input.compliance.fssaiNumber },
  });
  if (!existingCompliance) {
    await prisma.complianceRecord.create({
      data: {
        businessId: business.id,
        fssaiNumber: input.compliance.fssaiNumber,
        licenceType: input.compliance.licenceType,
        validFrom: input.compliance.validFrom,
        expiryDate: input.compliance.expiryDate,
        gstin: input.compliance.gstin,
        documentReference: input.compliance.documentReference,
        status: input.compliance.status,
        reviewNotes: input.compliance.reviewNotes,
        reviewedByUserId: input.compliance.status === 'pending' ? null : input.adminUserId,
        reviewedAt: input.compliance.status === 'pending' ? null : new Date(),
        submittedByUserId: owner.id,
      },
    });
  }

  return { owner, business, units: createdUnits };
}

async function ensureProductWithVariant(input: {
  businessId: string;
  brandName: string;
  categoryId: string;
  name: string;
  description: string;
  imageUrl: string;
  ingredients: string;
  allergenInfo: string;
  storageNotes: string;
  shelfLifeNotes: string;
  variants: Array<{
    sku: string;
    displayName: string;
    packageDescription: string;
    packageSizeText: string;
    saleUnit: string;
    moq: number;
    tiers: Array<{ minQuantity: number; unitPricePaise: number }>;
    batches: Array<{
      unitId: string;
      lotCode: string;
      mfgDaysAgo: number;
      expiryDaysAhead: number;
      quantityOnHand: number;
    }>;
  }>;
  unitIds: string[];
  actorUserId: string;
}) {
  let product = await prisma.product.findFirst({
    where: { businessId: input.businessId, name: input.name },
  });

  if (!product) {
    product = await prisma.product.create({
      data: {
        businessId: input.businessId,
        categoryId: input.categoryId,
        brandName: input.brandName,
        name: input.name,
        description: input.description,
        imageUrl: input.imageUrl,
        ingredients: input.ingredients,
        allergenInfo: input.allergenInfo,
        storageNotes: input.storageNotes,
        shelfLifeNotes: input.shelfLifeNotes,
        status: 'published',
      },
    });
  }

  const createdVariants = [];
  for (const vInput of input.variants) {
    let variant = await prisma.productVariant.findUnique({
      where: { businessId_sku: { businessId: input.businessId, sku: vInput.sku } },
    });

    if (!variant) {
      variant = await prisma.productVariant.create({
        data: {
          productId: product.id,
          businessId: input.businessId,
          sku: vInput.sku,
          displayName: vInput.displayName,
          packageDescription: vInput.packageDescription,
          packageSizeText: vInput.packageSizeText,
          saleUnit: vInput.saleUnit,
          moq: vInput.moq,
          imageUrl: input.imageUrl,
          status: 'active',
        },
      });

      await prisma.priceTier.createMany({
        data: vInput.tiers.map((t) => ({
          variantId: variant!.id,
          minQuantity: t.minQuantity,
          unitPricePaise: t.unitPricePaise,
        })),
      });

      for (const unitId of input.unitIds) {
        await prisma.variantUnitAvailability.upsert({
          where: { variantId_productionUnitId: { variantId: variant.id, productionUnitId: unitId } },
          update: { isAvailable: true },
          create: { variantId: variant.id, productionUnitId: unitId, isAvailable: true },
        });
      }

      for (const bInput of vInput.batches) {
        const batch = await prisma.inventoryBatch.create({
          data: {
            variantId: variant.id,
            productionUnitId: bInput.unitId,
            lotCode: bInput.lotCode,
            manufacturingDate: daysFromToday(-bInput.mfgDaysAgo),
            expiryDate: daysFromToday(bInput.expiryDaysAhead),
            quantityOnHand: bInput.quantityOnHand,
            quantityReserved: 0,
          },
        });
        await prisma.stockMovement.create({
          data: {
            batchId: batch.id,
            movementType: 'receipt',
            onHandDelta: bInput.quantityOnHand,
            reservedDelta: 0,
            reason: 'Initial seeded production batch',
            actorUserId: input.actorUserId,
          },
        });
      }
    }
    createdVariants.push(variant);
  }

  return { product, variants: createdVariants };
}

async function main() {
  const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@dairylink.local').toLowerCase();
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || 'AdminPass123!';
  const adminHash = await argon2.hash(adminPassword);
  const demoPassHash = await argon2.hash('DairyPass123!');

  const admin = await ensureUser({
    email: adminEmail,
    passwordHash: adminHash,
    fullName: 'Platform Administrator',
    phone: '+91-80-4000-0100',
    role: 'platform_admin',
    businessId: null,
  });

  // Categories
  const catMilk = await ensureCategory({ name: 'Milk', slug: 'milk', tracksBatches: true, tracksExpiry: true });
  const catPaneer = await ensureCategory({ name: 'Paneer', slug: 'paneer', tracksBatches: true, tracksExpiry: true });
  const catButter = await ensureCategory({ name: 'Butter', slug: 'butter', tracksBatches: true, tracksExpiry: true });
  const catGhee = await ensureCategory({ name: 'Ghee', slug: 'ghee', tracksBatches: true, tracksExpiry: true });
  const catCurd = await ensureCategory({ name: 'Curd', slug: 'curd', tracksBatches: true, tracksExpiry: true });
  const catCheese = await ensureCategory({ name: 'Cheese', slug: 'cheese', tracksBatches: true, tracksExpiry: true });
  const catButtermilk = await ensureCategory({ name: 'Buttermilk', slug: 'buttermilk', tracksBatches: true, tracksExpiry: true });
  await ensureCategory({ name: 'Cream', slug: 'cream', tracksBatches: true, tracksExpiry: true });

  // 1. Milko Farms
  const milko = await ensureManufacturer({
    ownerEmail: 'milko.owner@dairylink.local',
    ownerName: 'Arjun Menon',
    ownerPhone: '+91-98422-10101',
    passwordHash: demoPassHash,
    legalName: 'Milko Farms Dairy Products Pvt Ltd',
    displayName: 'Milko Farms',
    businessEmail: 'wholesale@milkofarms.example',
    businessPhone: '+91-422-2401100',
    submittedDetails: 'Fictional South India pasteurized milk, paneer, curd, and chilled buttermilk producer.',
    gstin: '33AABCM4512K1Z5',
    fssaiNumber: '12426003000412',
    expiryAlertLeadDays: 5,
    address: { line1: '18 Dairy Industrial Park', city: 'Coimbatore', state: 'Tamil Nadu', postalCode: '641018' },
    deliverySetting: {
      chargePaise: 5000,
      minimumOrderPaise: 100000,
      conditionsNote: '₹50 flat chilled-van charge per order; minimum merchandise order ₹1,000.',
    },
    units: [
      {
        name: 'Coimbatore Central Plant',
        contactName: 'Priya Nair',
        contactPhone: '+91-98422-10102',
        line1: '18 Dairy Industrial Park',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        postalCode: '641018',
      },
      {
        name: 'Pollachi Chilling Unit',
        contactName: 'Karthik Rajan',
        contactPhone: '+91-98422-10103',
        line1: '7 Agro Estate Road',
        city: 'Pollachi',
        state: 'Tamil Nadu',
        postalCode: '642001',
      },
    ],
    compliance: {
      fssaiNumber: '12426003000412',
      licenceType: 'state_licence',
      validFrom: daysFromToday(-180),
      expiryDate: daysFromToday(540),
      gstin: '33AABCM4512K1Z5',
      status: 'verified',
      reviewNotes: 'Manual portfolio verification completed for Milko Farms.',
      documentReference: 'FSSAI-STATE-TN-12426003000412.pdf',
    },
    adminUserId: admin.id,
  });

  const milkoStaff = await ensureUser({
    email: 'milko.staff@dairylink.local',
    passwordHash: demoPassHash,
    fullName: 'Priya Nair',
    phone: '+91-98422-10102',
    role: 'manufacturer_staff',
    businessId: milko.business.id,
  });

  await prisma.staffAssignment.upsert({
    where: {
      userId_productionUnitId: { userId: milkoStaff.id, productionUnitId: milko.units[0].id },
    },
    update: {},
    create: { userId: milkoStaff.id, productionUnitId: milko.units[0].id },
  });

  // Milko Farms Products
  const milkoMilk = await ensureProductWithVariant({
    businessId: milko.business.id,
    brandName: 'Milko Farms',
    categoryId: catMilk.id,
    name: 'Toned Fresh Milk',
    description: 'Daily pasteurized toned milk with 3.0% milk fat and 8.5% SNF for retail cold counters.',
    imageUrl: '/assets/products/milko-toned-milk.jpg',
    ingredients: 'Pasteurized cow and buffalo milk, standardized toned milk',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Keep continuously refrigerated at 2°C to 4°C. Do not freeze.',
    shelfLifeNotes: '4 days from manufacturing date when refrigerated',
    unitIds: milko.units.map((u) => u.id),
    actorUserId: milko.owner.id,
    variants: [
      {
        sku: 'MILKO-MILK-1L',
        displayName: '1 Litre Gable Carton',
        packageDescription: '1 Litre chilled gable-top carton',
        packageSizeText: '1 L',
        saleUnit: 'carton',
        moq: 20,
        tiers: [
          { minQuantity: 20, unitPricePaise: 5400 },
          { minQuantity: 100, unitPricePaise: 5000 },
          { minQuantity: 250, unitPricePaise: 4700 },
        ],
        batches: [
          { unitId: milko.units[0].id, lotCode: 'MF-MK-2601', mfgDaysAgo: 1, expiryDaysAhead: 3, quantityOnHand: 240 },
          { unitId: milko.units[0].id, lotCode: 'MF-MK-2602', mfgDaysAgo: 0, expiryDaysAhead: 5, quantityOnHand: 360 },
          { unitId: milko.units[1].id, lotCode: 'MF-MK-P101', mfgDaysAgo: 0, expiryDaysAhead: 4, quantityOnHand: 200 },
        ],
      },
      {
        sku: 'MILKO-MILK-500',
        displayName: '500 ml Pouch Crate',
        packageDescription: '500 ml food-grade pouch',
        packageSizeText: '500 ml',
        saleUnit: 'pouch',
        moq: 40,
        tiers: [
          { minQuantity: 40, unitPricePaise: 2800 },
          { minQuantity: 200, unitPricePaise: 2600 },
        ],
        batches: [
          { unitId: milko.units[0].id, lotCode: 'MF-MK5-101', mfgDaysAgo: 0, expiryDaysAhead: 3, quantityOnHand: 400 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: milko.business.id,
    brandName: 'Milko Farms',
    categoryId: catPaneer.id,
    name: 'Malai Fresh Paneer',
    description: 'Soft, rich malai paneer blocks vacuum-packed for consistent retail and HoReCa supply.',
    imageUrl: '/assets/products/milko-malai-paneer.jpg',
    ingredients: 'Fresh standardized buffalo milk, food-grade citric acid',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Keep chilled at 2°C to 4°C. Consume within 48 hours once opened.',
    shelfLifeNotes: '12 days sealed vacuum pack',
    unitIds: milko.units.map((u) => u.id),
    actorUserId: milko.owner.id,
    variants: [
      {
        sku: 'MILKO-PAN-500',
        displayName: '500 g Vacuum Block',
        packageDescription: '500 g vacuum-sealed malai paneer block',
        packageSizeText: '500 g',
        saleUnit: 'pack',
        moq: 10,
        tiers: [
          { minQuantity: 10, unitPricePaise: 18500 },
          { minQuantity: 50, unitPricePaise: 17200 },
          { minQuantity: 100, unitPricePaise: 16400 },
        ],
        batches: [
          { unitId: milko.units[0].id, lotCode: 'MF-PN-410', mfgDaysAgo: 2, expiryDaysAhead: 10, quantityOnHand: 150 },
          { unitId: milko.units[1].id, lotCode: 'MF-PN-412', mfgDaysAgo: 1, expiryDaysAhead: 12, quantityOnHand: 120 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: milko.business.id,
    brandName: 'Milko Farms',
    categoryId: catCurd.id,
    name: 'Probiotic Set Curd',
    description: 'Thick, creamy probiotic set curd cultured with live dairy strains.',
    imageUrl: '/assets/products/milko-set-curd.svg',
    ingredients: 'Pasteurized toned milk, milk solids, live probiotic culture',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Store refrigerated below 4°C.',
    shelfLifeNotes: '7 days from manufacture',
    unitIds: [milko.units[0].id],
    actorUserId: milko.owner.id,
    variants: [
      {
        sku: 'MILKO-CURD-500',
        displayName: '500 g Retail Tub',
        packageDescription: '500 g tamper-evident curd tub',
        packageSizeText: '500 g',
        saleUnit: 'tub',
        moq: 16,
        tiers: [
          { minQuantity: 16, unitPricePaise: 4200 },
          { minQuantity: 80, unitPricePaise: 3800 },
        ],
        batches: [
          { unitId: milko.units[0].id, lotCode: 'MF-CD-880', mfgDaysAgo: 1, expiryDaysAhead: 6, quantityOnHand: 220 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: milko.business.id,
    brandName: 'Milko Farms',
    categoryId: catButtermilk.id,
    name: 'Spiced Masala Buttermilk',
    description: 'Refreshing spiced chaas infused with roasted cumin, ginger, and curry leaves.',
    imageUrl: '/assets/products/milko-buttermilk.svg',
    ingredients: 'Cultured curd, water, roasted cumin, ginger extract, curry leaves, black salt',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Shake well before serving. Keep chilled at 2°C to 6°C.',
    shelfLifeNotes: '15 days chilled',
    unitIds: [milko.units[0].id],
    actorUserId: milko.owner.id,
    variants: [
      {
        sku: 'MILKO-BTM-500',
        displayName: '500 ml Chilled Bottle',
        packageDescription: '500 ml chilled PET bottle',
        packageSizeText: '500 ml',
        saleUnit: 'bottle',
        moq: 24,
        tiers: [
          { minQuantity: 24, unitPricePaise: 2400 },
          { minQuantity: 120, unitPricePaise: 2100 },
        ],
        batches: [
          { unitId: milko.units[0].id, lotCode: 'MF-BM-109', mfgDaysAgo: 2, expiryDaysAhead: 13, quantityOnHand: 300 },
        ],
      },
    ],
  });

  // 2. PureDairy
  const puredairy = await ensureManufacturer({
    ownerEmail: 'puredairy.owner@dairylink.local',
    ownerName: 'Devendra Patel',
    ownerPhone: '+91-98250-20201',
    passwordHash: demoPassHash,
    legalName: 'PureDairy Creamery Cooperative Ltd',
    displayName: 'PureDairy',
    businessEmail: 'b2b@puredairy.example',
    businessPhone: '+91-2692-240900',
    submittedDetails: 'Fictional Anand-based ghee, table butter, and full-cream milk cooperative.',
    gstin: '24AAACP8821R1Z2',
    fssaiNumber: '10726011000891',
    expiryAlertLeadDays: 14,
    address: { line1: '42 Milk Cooperative Road', city: 'Anand', state: 'Gujarat', postalCode: '388001' },
    deliverySetting: {
      chargePaise: 7500,
      minimumOrderPaise: 150000,
      conditionsNote: '₹75 flat hub dispatch charge; minimum order ₹1,500.',
    },
    units: [
      {
        name: 'Anand Creamery Unit',
        contactName: 'Hitesh Desai',
        contactPhone: '+91-98250-20202',
        line1: '42 Milk Cooperative Road',
        city: 'Anand',
        state: 'Gujarat',
        postalCode: '388001',
      },
    ],
    compliance: {
      fssaiNumber: '10726011000891',
      licenceType: 'central_licence',
      validFrom: daysFromToday(-220),
      expiryDate: daysFromToday(700),
      gstin: '24AAACP8821R1Z2',
      status: 'verified',
      reviewNotes: 'Central licence details reviewed and approved in portfolio admin queue.',
      documentReference: 'FSSAI-CENTRAL-GJ-10726011000891.pdf',
    },
    adminUserId: admin.id,
  });

  await ensureProductWithVariant({
    businessId: puredairy.business.id,
    brandName: 'PureDairy',
    categoryId: catGhee.id,
    name: 'Pure Cow Ghee',
    description: 'Slow-clarified golden granular cow ghee with rich traditional aroma for wholesale retail.',
    imageUrl: '/assets/products/puredairy-cow-ghee.jpg',
    ingredients: '100% Pure Cow Milk Fat',
    allergenInfo: 'Contains Milk Fat',
    storageNotes: 'Store in a cool, dry place away from direct sunlight.',
    shelfLifeNotes: '9 months from manufacture in sealed jar',
    unitIds: puredairy.units.map((u) => u.id),
    actorUserId: puredairy.owner.id,
    variants: [
      {
        sku: 'PURE-GHEE-1K',
        displayName: '1 kg Glass Jar',
        packageDescription: '1 kg tamper-sealed clear glass jar',
        packageSizeText: '1 kg',
        saleUnit: 'jar',
        moq: 6,
        tiers: [
          { minQuantity: 6, unitPricePaise: 64000 },
          { minQuantity: 24, unitPricePaise: 60500 },
          { minQuantity: 60, unitPricePaise: 58000 },
        ],
        batches: [
          { unitId: puredairy.units[0].id, lotCode: 'PD-GH-901', mfgDaysAgo: 15, expiryDaysAhead: 255, quantityOnHand: 180 },
          { unitId: puredairy.units[0].id, lotCode: 'PD-GH-905', mfgDaysAgo: 3, expiryDaysAhead: 267, quantityOnHand: 220 },
        ],
      },
      {
        sku: 'PURE-GHEE-500',
        displayName: '500 ml Glass Jar',
        packageDescription: '500 ml sealed glass jar',
        packageSizeText: '500 ml',
        saleUnit: 'jar',
        moq: 12,
        tiers: [
          { minQuantity: 12, unitPricePaise: 33500 },
          { minQuantity: 48, unitPricePaise: 31500 },
        ],
        batches: [
          { unitId: puredairy.units[0].id, lotCode: 'PD-GH5-302', mfgDaysAgo: 10, expiryDaysAhead: 260, quantityOnHand: 140 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: puredairy.business.id,
    brandName: 'PureDairy',
    categoryId: catButter.id,
    name: 'Salted Table Butter',
    description: 'Creamy pasteurized salted table butter wrapped in foil inside protective wholesale cartons.',
    imageUrl: '/assets/products/puredairy-table-butter.jpg',
    ingredients: 'Pasteurized milk fat (80% min), common edible salt (2%)',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Keep refrigerated at 4°C or below.',
    shelfLifeNotes: '6 months refrigerated',
    unitIds: puredairy.units.map((u) => u.id),
    actorUserId: puredairy.owner.id,
    variants: [
      {
        sku: 'PURE-BUT-500',
        displayName: '500 g Foil Carton',
        packageDescription: '500 g parchment-wrapped carton pack',
        packageSizeText: '500 g',
        saleUnit: 'pack',
        moq: 12,
        tiers: [
          { minQuantity: 12, unitPricePaise: 25500 },
          { minQuantity: 60, unitPricePaise: 23800 },
        ],
        batches: [
          { unitId: puredairy.units[0].id, lotCode: 'PD-BT-712', mfgDaysAgo: 12, expiryDaysAhead: 168, quantityOnHand: 260 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: puredairy.business.id,
    brandName: 'PureDairy',
    categoryId: catMilk.id,
    name: 'Full Cream Fresh Milk',
    description: 'Rich standardized 6.0% fat full cream milk ideal for sweet shops, cafes, and retail shelves.',
    imageUrl: '/assets/products/puredairy-full-cream-milk.svg',
    ingredients: 'Pasteurized full cream cow & buffalo milk',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Store chilled at 2°C to 4°C.',
    shelfLifeNotes: '5 days refrigerated',
    unitIds: puredairy.units.map((u) => u.id),
    actorUserId: puredairy.owner.id,
    variants: [
      {
        sku: 'PURE-MILK-1L',
        displayName: '1 Litre Gable Carton',
        packageDescription: '1 Litre full cream carton',
        packageSizeText: '1 L',
        saleUnit: 'carton',
        moq: 20,
        tiers: [
          { minQuantity: 20, unitPricePaise: 6400 },
          { minQuantity: 100, unitPricePaise: 5900 },
        ],
        batches: [
          { unitId: puredairy.units[0].id, lotCode: 'PD-FC-114', mfgDaysAgo: 1, expiryDaysAhead: 4, quantityOnHand: 320 },
        ],
      },
    ],
  });

  // 3. FreshFields Dairy
  const freshfields = await ensureManufacturer({
    ownerEmail: 'freshfields.owner@dairylink.local',
    ownerName: 'Sneha Kulkarni',
    ownerPhone: '+91-98230-30301',
    passwordHash: demoPassHash,
    legalName: 'FreshFields Dairy Collective Pvt Ltd',
    displayName: 'FreshFields Dairy',
    businessEmail: 'orders@freshfields.example',
    businessPhone: '+91-20-25604400',
    submittedDetails: 'Fictional Maharashtra producer of artisan cheddar cheese, farmhouse curd, paneer, and UHT buttermilk.',
    gstin: '27AAACF3310M1Z9',
    fssaiNumber: '11526034001124',
    expiryAlertLeadDays: 7,
    address: { line1: '91 Sahyadri Food Park', city: 'Pune', state: 'Maharashtra', postalCode: '411045' },
    deliverySetting: {
      chargePaise: 0,
      minimumOrderPaise: 200000,
      conditionsNote: 'Free wholesale delivery on qualifying orders of ₹2,000 or more.',
    },
    units: [
      {
        name: 'Baramati Farmstead Unit',
        contactName: 'Rohan Joshi',
        contactPhone: '+91-98230-30302',
        line1: '14 MIDC Baramati',
        city: 'Baramati',
        state: 'Maharashtra',
        postalCode: '413133',
      },
    ],
    compliance: {
      fssaiNumber: '11526034001124',
      licenceType: 'state_licence',
      validFrom: daysFromToday(-30),
      expiryDate: daysFromToday(335),
      gstin: '27AAACF3310M1Z9',
      status: 'pending',
      reviewNotes: null,
      documentReference: 'FSSAI-MH-11526034001124-Renewal.pdf',
    },
    adminUserId: admin.id,
  });

  await ensureProductWithVariant({
    businessId: freshfields.business.id,
    brandName: 'FreshFields Dairy',
    categoryId: catCheese.id,
    name: 'Artisan Cheddar Cheese',
    description: 'Aged vegetarian-rennet block cheddar cheese crafted for bakeries, cafes, and supermarkets.',
    imageUrl: '/assets/products/freshfields-cheese.jpg',
    ingredients: 'Pasteurized cow milk, vegetarian microbial rennet, starter culture, salt',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Keep refrigerated between 2°C and 5°C. Wrap tightly after opening.',
    shelfLifeNotes: '120 days vacuum sealed',
    unitIds: freshfields.units.map((u) => u.id),
    actorUserId: freshfields.owner.id,
    variants: [
      {
        sku: 'FF-CHZ-1K',
        displayName: '1 kg Catering Block',
        packageDescription: '1 kg vacuum-packed cheddar cheese block',
        packageSizeText: '1 kg',
        saleUnit: 'block',
        moq: 5,
        tiers: [
          { minQuantity: 5, unitPricePaise: 52000 },
          { minQuantity: 20, unitPricePaise: 48500 },
          { minQuantity: 50, unitPricePaise: 46000 },
        ],
        batches: [
          { unitId: freshfields.units[0].id, lotCode: 'FF-CH-301', mfgDaysAgo: 20, expiryDaysAhead: 100, quantityOnHand: 95 },
          { unitId: freshfields.units[0].id, lotCode: 'FF-CH-305', mfgDaysAgo: 5, expiryDaysAhead: 115, quantityOnHand: 120 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: freshfields.business.id,
    brandName: 'FreshFields Dairy',
    categoryId: catCurd.id,
    name: 'Farmhouse Set Curd',
    description: 'Rich cow-milk probiotic set curd in resealable 1 kg wholesale tubs.',
    imageUrl: '/assets/products/freshfields-curd.jpg',
    ingredients: 'Homogenized cow milk, active lactic & probiotic cultures',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Keep refrigerated below 4°C.',
    shelfLifeNotes: '8 days',
    unitIds: freshfields.units.map((u) => u.id),
    actorUserId: freshfields.owner.id,
    variants: [
      {
        sku: 'FF-CURD-1K',
        displayName: '1 kg Probiotic Tub',
        packageDescription: '1 kg resealable food-grade tub',
        packageSizeText: '1 kg',
        saleUnit: 'tub',
        moq: 10,
        tiers: [
          { minQuantity: 10, unitPricePaise: 8200 },
          { minQuantity: 40, unitPricePaise: 7500 },
        ],
        batches: [
          { unitId: freshfields.units[0].id, lotCode: 'FF-CD-204', mfgDaysAgo: 1, expiryDaysAhead: 7, quantityOnHand: 180 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: freshfields.business.id,
    brandName: 'FreshFields Dairy',
    categoryId: catButtermilk.id,
    name: 'Classic Chilled Buttermilk',
    description: 'Lightly salted refreshing buttermilk in 200 ml tetra packs (case of 24).',
    imageUrl: '/assets/products/freshfields-classic-buttermilk.svg',
    ingredients: 'Cultured skimmed milk, water, iodized salt',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Refrigerate at 4°C before serving.',
    shelfLifeNotes: '30 days chilled',
    unitIds: freshfields.units.map((u) => u.id),
    actorUserId: freshfields.owner.id,
    variants: [
      {
        sku: 'FF-BTM-200',
        displayName: '200 ml Case (24 packs)',
        packageDescription: 'Case of 24 × 200 ml tetra packs',
        packageSizeText: '24 × 200 ml',
        saleUnit: 'case',
        moq: 10,
        tiers: [
          { minQuantity: 10, unitPricePaise: 34000 },
          { minQuantity: 30, unitPricePaise: 31500 },
        ],
        batches: [
          { unitId: freshfields.units[0].id, lotCode: 'FF-BM-511', mfgDaysAgo: 4, expiryDaysAhead: 26, quantityOnHand: 140 },
        ],
      },
    ],
  });

  await ensureProductWithVariant({
    businessId: freshfields.business.id,
    brandName: 'FreshFields Dairy',
    categoryId: catPaneer.id,
    name: 'Farm Fresh Malai Paneer',
    description: 'Catering-grade 1 kg cow-milk paneer block engineered for clean dicing and grilling.',
    imageUrl: '/assets/products/freshfields-farm-paneer.svg',
    ingredients: 'Whole cow milk, lactic acid coagulant',
    allergenInfo: 'Contains Milk',
    storageNotes: 'Store chilled at 2°C to 4°C.',
    shelfLifeNotes: '10 days sealed',
    unitIds: freshfields.units.map((u) => u.id),
    actorUserId: freshfields.owner.id,
    variants: [
      {
        sku: 'FF-PAN-1K',
        displayName: '1 kg Catering Block',
        packageDescription: '1 kg vacuum paneer block',
        packageSizeText: '1 kg',
        saleUnit: 'block',
        moq: 8,
        tiers: [
          { minQuantity: 8, unitPricePaise: 35500 },
          { minQuantity: 32, unitPricePaise: 33500 },
        ],
        batches: [
          { unitId: freshfields.units[0].id, lotCode: 'FF-PN-601', mfgDaysAgo: 1, expiryDaysAhead: 9, quantityOnHand: 110 },
        ],
      },
    ],
  });

  // 4. Retailers: Fresh Cart Retail (approved) & Metro Mart Grocers (pending_review)
  const retOwner = await ensureUser({
    email: 'retailer.owner@dairylink.local',
    passwordHash: demoPassHash,
    fullName: 'Kiran Shah',
    phone: '+91-98450-40401',
    role: 'retailer_owner',
  });

  let freshCart = retOwner.businessId
    ? await prisma.business.findUnique({ where: { id: retOwner.businessId } })
    : await prisma.business.findFirst({ where: { displayName: 'Fresh Cart Retail', type: 'retailer' } });

  if (!freshCart) {
    const retAddr = await prisma.address.create({
      data: {
        line1: '42 12th Main Road, Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        country: 'IN',
      },
    });
    freshCart = await prisma.business.create({
      data: {
        type: 'retailer',
        legalName: 'Fresh Cart Retail Enterprises LLP',
        displayName: 'Fresh Cart Retail',
        email: 'procurement@freshcart.example',
        phone: '+91-80-41239900',
        status: 'approved',
        registeredAddressId: retAddr.id,
        submittedDetails: 'Multi-branch supermarket retailer procuring chilled dairy daily.',
        gstin: '29AABCF1122D1Z4',
        fssaiNumber: '21226188000511',
        reviewNote: 'Verified demonstration retailer profile.',
        reviewedByUserId: admin.id,
        reviewedAt: new Date(),
        createdByUserId: retOwner.id,
      },
    });
    await prisma.user.update({ where: { id: retOwner.id }, data: { businessId: freshCart.id } });
  }

  let branchIndiranagar = await prisma.retailerBranch.findUnique({
    where: { businessId_name: { businessId: freshCart.id, name: 'Indiranagar Branch' } },
  });
  if (!branchIndiranagar) {
    const b1Addr = await prisma.address.create({
      data: { line1: '42 12th Main Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560038', country: 'IN' },
    });
    branchIndiranagar = await prisma.retailerBranch.create({
      data: {
        businessId: freshCart.id,
        name: 'Indiranagar Branch',
        addressId: b1Addr.id,
        contactName: 'Neha Rao',
        contactPhone: '+91-98450-40402',
        status: 'active',
      },
    });
  }

  let branchWhitefield = await prisma.retailerBranch.findUnique({
    where: { businessId_name: { businessId: freshCart.id, name: 'Whitefield Branch' } },
  });
  if (!branchWhitefield) {
    const b2Addr = await prisma.address.create({
      data: { line1: '8 ITPL Main Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560066', country: 'IN' },
    });
    branchWhitefield = await prisma.retailerBranch.create({
      data: {
        businessId: freshCart.id,
        name: 'Whitefield Branch',
        addressId: b2Addr.id,
        contactName: 'Kiran Shah',
        contactPhone: '+91-98450-40401',
        status: 'active',
      },
    });
  }

  const retStaff = await ensureUser({
    email: 'retailer.staff@dairylink.local',
    passwordHash: demoPassHash,
    fullName: 'Neha Rao',
    phone: '+91-98450-40402',
    role: 'retailer_staff',
    businessId: freshCart.id,
  });

  await prisma.staffAssignment.upsert({
    where: {
      userId_retailerBranchId: { userId: retStaff.id, retailerBranchId: branchIndiranagar.id },
    },
    update: {},
    create: { userId: retStaff.id, retailerBranchId: branchIndiranagar.id },
  });

  // Credit approval from Milko Farms to Fresh Cart Retail
  await prisma.creditApproval.upsert({
    where: {
      manufacturerBusinessId_retailerBusinessId: {
        manufacturerBusinessId: milko.business.id,
        retailerBusinessId: freshCart.id,
      },
    },
    update: {},
    create: {
      manufacturerBusinessId: milko.business.id,
      retailerBusinessId: freshCart.id,
      status: 'approved',
      termsText: 'Simulated 14-day business credit up to ₹50,000 for daily dairy procurement.',
      creditLimitPaise: 5000000,
      paymentTermDays: 14,
      approvedByUserId: milko.owner.id,
    },
  });

  // Pending review retailer for Admin queue
  const metroOwner = await ensureUser({
    email: 'metromart.owner@dairylink.local',
    passwordHash: demoPassHash,
    fullName: 'Vikram Sawant',
    phone: '+91-98201-55501',
    role: 'retailer_owner',
  });
  if (!metroOwner.businessId) {
    const metroAddr = await prisma.address.create({
      data: { line1: '19 Link Road, Andheri West', city: 'Mumbai', state: 'Maharashtra', postalCode: '400053', country: 'IN' },
    });
    const metro = await prisma.business.create({
      data: {
        type: 'retailer',
        legalName: 'Metro Mart Grocers Pvt Ltd',
        displayName: 'Metro Mart Grocers',
        email: 'ops@metromart.example',
        phone: '+91-22-26301100',
        status: 'pending_review',
        registeredAddressId: metroAddr.id,
        submittedDetails: 'Regional grocery chain awaiting administrator approval.',
        gstin: '27AAACM9911G1Z1',
        fssaiNumber: '21526012000777',
        createdByUserId: metroOwner.id,
      },
    });
    await prisma.user.update({ where: { id: metroOwner.id }, data: { businessId: metro.id } });
  }

  // Sample submitted order if none exist yet
  const existingOrders = await prisma.order.count();
  if (existingOrders === 0) {
    const milkVariant = milkoMilk.variants[0];
    await prisma.order.create({
      data: {
        orderNumber: 'DL-0001',
        retailerBusinessId: freshCart.id,
        retailerBranchId: branchIndiranagar.id,
        manufacturerBusinessId: milko.business.id,
        placedByUserId: retOwner.id,
        status: 'submitted',
        subtotalPaise: 40 * 5400,
        deliveryChargePaise: 5000,
        deliveryConditionsSnapshot: '₹50 flat chilled-van charge per order; minimum merchandise order ₹1,000.',
        minimumOrderPaiseSnapshot: 100000,
        taxPaise: null,
        totalPaise: 40 * 5400 + 5000,
        currency: 'INR',
        items: {
          create: {
            variantId: milkVariant.id,
            productName: 'Milko Farms — Toned Fresh Milk',
            variantName: milkVariant.displayName,
            sku: milkVariant.sku,
            packageDescription: milkVariant.packageDescription,
            saleUnit: milkVariant.saleUnit,
            quantity: 40,
            unitPricePaise: 5400,
            tierMinQuantity: 20,
            lineTotalPaise: 40 * 5400,
          },
        },
        statusEvents: {
          create: {
            fromStatus: null,
            toStatus: 'submitted',
            actorUserId: retOwner.id,
          },
        },
        payment: {
          create: {
            method: 'pay_on_delivery',
            status: 'due_on_delivery',
            amountPaise: 40 * 5400 + 5000,
            simulated: true,
          },
        },
      },
    });
  }

  console.log('Seed completed: Admin, 3 dairy brands (Milko Farms, PureDairy, FreshFields Dairy), 2 retailers, categories, products, variants, tiers, batches, compliance, and sample order.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
