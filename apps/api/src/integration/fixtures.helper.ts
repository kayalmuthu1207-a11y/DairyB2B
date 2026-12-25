import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import type { AuthService } from '../auth/auth.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { QaCleanupTracker } from './test-db.helper.js';

export interface MockExpressRes {
  cookies: Record<string, string>;
  clearedCookies: string[];
  cookie: (name: string, value: string, options?: unknown) => void;
  clearCookie: (name: string, options?: unknown) => void;
}

export function createMockRes(): MockExpressRes {
  const res: MockExpressRes = {
    cookies: {},
    clearedCookies: [],
    cookie(name: string, value: string) {
      res.cookies[name] = value;
    },
    clearCookie(name: string) {
      delete res.cookies[name];
      res.clearedCookies.push(name);
    },
  };
  return res;
}

export function makeAuthReq(accessToken: string) {
  return {
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  };
}

export function makeRefreshCookieReq(refreshToken: string) {
  return {
    headers: {
      cookie: `dairylink_refresh=${encodeURIComponent(refreshToken)}`,
    },
  };
}

export interface MarketplaceFixture {
  tag: string;
  password: string;
  manufacturerOwnerId: string;
  manufacturerOwnerToken: string;
  manufacturerBusinessId: string;
  productionUnitId: string;
  categoryId: string;
  productId: string;
  variantId: string;
  retailerOwnerId: string;
  retailerOwnerToken: string;
  retailerStaffId: string;
  retailerStaffToken: string;
  retailerBusinessId: string;
  retailerBranchId: string;
}

export async function createMarketplaceFixture(
  prisma: PrismaService,
  authService: AuthService,
  tracker: QaCleanupTracker,
  options?: {
    unitPricePaise?: number;
    moq?: number;
    quantityIncrement?: number;
    minimumOrderPaise?: number;
    deliveryChargePaise?: number;
  },
): Promise<MarketplaceFixture> {
  const tag = randomUUID().slice(0, 8);
  const password = `QaPass!${tag}#2026`;
  const passwordHash = await argon2.hash(password);

  const unitPricePaise = options?.unitPricePaise ?? 10000;
  const moq = options?.moq ?? 1;
  const quantityIncrement = options?.quantityIncrement ?? 1;
  const minimumOrderPaise = options?.minimumOrderPaise ?? 0;
  const deliveryChargePaise = options?.deliveryChargePaise ?? 0;

  const mfgAddress = await prisma.address.create({
    data: {
      line1: `Plant Road ${tag}`,
      city: 'Anand',
      state: 'Gujarat',
      postalCode: '388001',
      country: 'IN',
    },
  });
  tracker.addressIds.push(mfgAddress.id);

  const mfgOwner = await prisma.user.create({
    data: {
      email: `mfg-owner-${tag}@qa-test.invalid`,
      passwordHash,
      fullName: `QA Manufacturer Owner ${tag}`,
      role: 'manufacturer_owner',
      mustChangePassword: false,
      status: 'active',
    },
  });
  tracker.userIds.push(mfgOwner.id);

  const mfgBusiness = await prisma.business.create({
    data: {
      type: 'manufacturer',
      legalName: `QA Dairy Plant ${tag} Pvt Ltd`,
      displayName: `QA Dairy Plant ${tag}`,
      email: `mfg-biz-${tag}@qa-test.invalid`,
      phone: '9800000001',
      status: 'approved',
      registeredAddressId: mfgAddress.id,
      submittedDetails: 'QA integration fixture manufacturer business',
      createdByUserId: mfgOwner.id,
    },
  });
  tracker.businessIds.push(mfgBusiness.id);

  await prisma.user.update({
    where: { id: mfgOwner.id },
    data: { businessId: mfgBusiness.id },
  });

  await prisma.manufacturerDeliverySetting.create({
    data: {
      businessId: mfgBusiness.id,
      chargePaise: deliveryChargePaise,
      minimumOrderPaise,
      conditionsNote: 'QA integration delivery setup',
    },
  });

  const unitAddress = await prisma.address.create({
    data: {
      line1: `Cold Room ${tag}`,
      city: 'Anand',
      state: 'Gujarat',
      postalCode: '388001',
      country: 'IN',
    },
  });
  tracker.addressIds.push(unitAddress.id);

  const productionUnit = await prisma.productionUnit.create({
    data: {
      businessId: mfgBusiness.id,
      name: `Unit-${tag}`,
      addressId: unitAddress.id,
      contactName: 'Unit Lead',
      contactPhone: '9800000002',
      status: 'active',
    },
  });

  const category = await prisma.productCategory.create({
    data: {
      name: `QA Fresh Dairy ${tag}`,
      slug: `qa-fresh-dairy-${tag}`,
      tracksBatches: true,
      tracksExpiry: true,
    },
  });
  tracker.categoryIds.push(category.id);

  const product = await prisma.product.create({
    data: {
      businessId: mfgBusiness.id,
      categoryId: category.id,
      brandName: `QABrand-${tag}`,
      name: `QA Standardized Milk ${tag}`,
      description: 'Integration test dairy SKU',
      status: 'published',
    },
  });

  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      businessId: mfgBusiness.id,
      sku: `QA-SKU-${tag}`,
      displayName: '10L Crate',
      packageDescription: '10L insulated crate',
      saleUnit: 'crate',
      moq,
      quantityIncrement,
      status: 'active',
    },
  });

  await prisma.priceTier.create({
    data: {
      variantId: variant.id,
      minQuantity: 1,
      unitPricePaise,
    },
  });

  await prisma.variantUnitAvailability.create({
    data: {
      variantId: variant.id,
      productionUnitId: productionUnit.id,
      isAvailable: true,
    },
  });

  const retAddress = await prisma.address.create({
    data: {
      line1: `Market Street ${tag}`,
      city: 'Ahmedabad',
      state: 'Gujarat',
      postalCode: '380001',
      country: 'IN',
    },
  });
  tracker.addressIds.push(retAddress.id);

  const retOwner = await prisma.user.create({
    data: {
      email: `ret-owner-${tag}@qa-test.invalid`,
      passwordHash,
      fullName: `QA Retailer Owner ${tag}`,
      role: 'retailer_owner',
      mustChangePassword: false,
      status: 'active',
    },
  });
  tracker.userIds.push(retOwner.id);

  const retBusiness = await prisma.business.create({
    data: {
      type: 'retailer',
      legalName: `QA Fresh Mart ${tag} LLP`,
      displayName: `QA Fresh Mart ${tag}`,
      email: `ret-biz-${tag}@qa-test.invalid`,
      phone: '9800000003',
      status: 'approved',
      registeredAddressId: retAddress.id,
      submittedDetails: 'QA integration fixture retailer business',
      createdByUserId: retOwner.id,
    },
  });
  tracker.businessIds.push(retBusiness.id);

  await prisma.user.update({
    where: { id: retOwner.id },
    data: { businessId: retBusiness.id },
  });

  const branchAddress = await prisma.address.create({
    data: {
      line1: `Branch Outlet ${tag}`,
      city: 'Ahmedabad',
      state: 'Gujarat',
      postalCode: '380002',
      country: 'IN',
    },
  });
  tracker.addressIds.push(branchAddress.id);

  const branch = await prisma.retailerBranch.create({
    data: {
      businessId: retBusiness.id,
      name: `Branch-${tag}`,
      addressId: branchAddress.id,
      contactName: 'Branch Manager',
      contactPhone: '9800000004',
      status: 'active',
    },
  });

  const retStaff = await prisma.user.create({
    data: {
      email: `ret-staff-${tag}@qa-test.invalid`,
      passwordHash,
      fullName: `QA Retailer Staff ${tag}`,
      role: 'retailer_staff',
      businessId: retBusiness.id,
      mustChangePassword: false,
      status: 'active',
    },
  });
  tracker.userIds.push(retStaff.id);

  await prisma.staffAssignment.create({
    data: {
      userId: retStaff.id,
      retailerBranchId: branch.id,
    },
  });

  const mfgSession = await authService.login({ email: mfgOwner.email, password }, createMockRes());
  const retOwnerSession = await authService.login({ email: retOwner.email, password }, createMockRes());
  const retStaffSession = await authService.login({ email: retStaff.email, password }, createMockRes());

  return {
    tag,
    password,
    manufacturerOwnerId: mfgOwner.id,
    manufacturerOwnerToken: mfgSession.accessToken,
    manufacturerBusinessId: mfgBusiness.id,
    productionUnitId: productionUnit.id,
    categoryId: category.id,
    productId: product.id,
    variantId: variant.id,
    retailerOwnerId: retOwner.id,
    retailerOwnerToken: retOwnerSession.accessToken,
    retailerStaffId: retStaff.id,
    retailerStaffToken: retStaffSession.accessToken,
    retailerBusinessId: retBusiness.id,
    retailerBranchId: branch.id,
  };
}
