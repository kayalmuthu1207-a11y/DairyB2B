import { Injectable } from '@nestjs/common';
import { Prisma, ProductStatus, VariantStatus } from '@prisma/client';
import { AccessService } from '../common/access.service.js';
import { isNonEmptyString, throwApiError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AccessService,
  ) {}

  private serializeProductForManufacturer(product: any) {
    return {
      ...product,
      variants: (product.variants ?? []).map((variant: any) => {
        const batches = variant.inventoryBatches ?? [];
        const totalOnHand = batches.reduce((sum: number, b: any) => sum + Number(b.quantityOnHand ?? 0), 0);
        const totalReserved = batches.reduce((sum: number, b: any) => sum + Number(b.quantityReserved ?? 0), 0);
        const totalAvailable = totalOnHand - totalReserved;
        return {
          ...variant,
          quantityIncrementEnforced: Boolean(variant.quantityIncrement),
          stockSummary: {
            totalOnHand,
            totalReserved,
            totalAvailable,
          },
          priceTiers: [...(variant.priceTiers ?? [])].sort((a: any, b: any) => a.minQuantity - b.minQuantity),
        };
      }),
    };
  }

  async listManufacturerProducts(req: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    const products = await this.prisma.product.findMany({
      where: { businessId: business.id },
      include: {
        category: true,
        variants: {
          include: {
            priceTiers: { orderBy: { minQuantity: 'asc' } },
            unitAvailabilities: {
              include: {
                productionUnit: { select: { id: true, name: true, status: true } },
              },
            },
            inventoryBatches: {
              select: {
                id: true,
                productionUnitId: true,
                lotCode: true,
                manufacturingDate: true,
                expiryDate: true,
                quantityOnHand: true,
                quantityReserved: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return products.map((product) => this.serializeProductForManufacturer(product));
  }

  async getManufacturerProductById(req: any, productId: string) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer access required.');
    }
    const business = await this.accessService.requireBusiness(user);

    const product = await this.prisma.product.findFirst({
      where: { id: productId, businessId: business.id },
      include: {
        category: true,
        variants: {
          include: {
            priceTiers: { orderBy: { minQuantity: 'asc' } },
            unitAvailabilities: {
              include: {
                productionUnit: { select: { id: true, name: true, status: true } },
              },
            },
            inventoryBatches: {
              select: {
                id: true,
                productionUnitId: true,
                lotCode: true,
                manufacturingDate: true,
                expiryDate: true,
                quantityOnHand: true,
                quantityReserved: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!product) {
      throwApiError(404, 'product_not_found', 'Product not found.');
    }

    return this.serializeProductForManufacturer(product);
  }

  async createProduct(req: any, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can create products.');
    }
    const business = await this.accessService.requireBusiness(user);
    if (business.type !== 'manufacturer') {
      throwApiError(403, 'wrong_business_type', 'Manufacturer business required.');
    }

    const categoryId = String(input?.categoryId ?? '').trim();
    const category = await this.prisma.productCategory.findUnique({ where: { id: categoryId } });
    if (!category) {
      throwApiError(400, 'validation_failed', 'A valid product categoryId is required.');
    }

    const name = String(input?.name ?? '').trim();
    const description = String(input?.description ?? '').trim();
    const brandName = String(input?.brandName ?? business.displayName).trim();

    if (!isNonEmptyString(name, 2, 160)) {
      throwApiError(400, 'validation_failed', 'Product name must be 2 to 160 characters.');
    }
    if (!isNonEmptyString(description, 2, 2000)) {
      throwApiError(400, 'validation_failed', 'Product description must be 2 to 2000 characters.');
    }

    const created = await this.prisma.product.create({
      data: {
        businessId: business.id,
        categoryId: category.id,
        brandName,
        name,
        description,
        imageUrl: input?.imageUrl ? String(input.imageUrl).trim() : null,
        ingredients: input?.ingredients ? String(input.ingredients).trim() : null,
        allergenInfo: input?.allergenInfo ? String(input.allergenInfo).trim() : null,
        storageNotes: input?.storageNotes ? String(input.storageNotes).trim() : null,
        shelfLifeNotes: input?.shelfLifeNotes ? String(input.shelfLifeNotes).trim() : null,
        status: 'draft',
      },
      include: {
        category: true,
        variants: true,
      },
    });

    return this.serializeProductForManufacturer(created);
  }

  private async verifyPublishable(businessId: string, businessStatus: string, productId: string) {
    if (businessStatus !== 'approved') {
      throwApiError(409, 'not_publishable', 'Business must be approved by a platform administrator before publishing products.');
    }

    const product = await this.prisma.product.findFirst({
      where: { id: productId, businessId },
      include: {
        variants: {
          where: { status: 'active' },
          include: {
            priceTiers: true,
            unitAvailabilities: {
              where: { isAvailable: true },
              include: { productionUnit: true },
            },
          },
        },
      },
    });

    if (!product) {
      throwApiError(404, 'product_not_found', 'Product not found.');
    }

    const publishableVariant = product.variants.find((variant) => {
      const hasValidTier =
        variant.priceTiers.length > 0 &&
        variant.priceTiers.some((tier) => tier.minQuantity <= variant.moq);
      const hasActiveUnit = variant.unitAvailabilities.some(
        (avail) => avail.isAvailable && avail.productionUnit.status === 'active',
      );
      return hasValidTier && hasActiveUnit;
    });

    if (!publishableVariant) {
      throwApiError(
        409,
        'not_publishable',
        'Publishing requires at least one active variant with a price tier covering its MOQ and availability at an active production unit.',
      );
    }
  }

  private async assertPublishedInvariantIfNeeded(
    tx: Prisma.TransactionClient,
    productId: string,
    productStatus: ProductStatus,
  ) {
    if (productStatus !== 'published') {
      return;
    }

    const variants = await tx.productVariant.findMany({
      where: { productId, status: 'active' },
      include: {
        priceTiers: true,
        unitAvailabilities: {
          where: { isAvailable: true },
          include: { productionUnit: true },
        },
      },
    });

    const stillPublishable = variants.some((variant) => {
      const hasValidTier =
        variant.priceTiers.length > 0 &&
        variant.priceTiers.some((tier) => tier.minQuantity <= variant.moq);
      const hasActiveUnit = variant.unitAvailabilities.some(
        (avail) => avail.isAvailable && avail.productionUnit.status === 'active',
      );
      return hasValidTier && hasActiveUnit;
    });

    if (!stillPublishable) {
      throwApiError(
        409,
        'not_publishable',
        'A published product must keep at least one active variant with a qualifying price tier and an active available production unit. Unpublish the product to draft first.',
      );
    }
  }

  async updateProduct(req: any, productId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can update products.');
    }
    const business = await this.accessService.requireBusiness(user);

    const existing = await this.prisma.product.findFirst({
      where: { id: productId, businessId: business.id },
    });
    if (!existing) {
      throwApiError(404, 'product_not_found', 'Product not found.');
    }

    const nextStatus = input?.status ? (String(input.status) as ProductStatus) : undefined;
    if (nextStatus && !['draft', 'published', 'archived'].includes(nextStatus)) {
      throwApiError(400, 'validation_failed', 'status must be draft, published, or archived.');
    }

    if (nextStatus === 'published') {
      await this.verifyPublishable(business.id, business.status, productId);
    }

    if (input?.categoryId && String(input.categoryId) !== existing.categoryId) {
      const category = await this.prisma.productCategory.findUnique({ where: { id: String(input.categoryId) } });
      if (!category) {
        throwApiError(400, 'validation_failed', 'Invalid categoryId.');
      }

      const existingBatches = await this.prisma.inventoryBatch.findMany({
        where: { variant: { productId: existing.id } },
        select: { lotCode: true, expiryDate: true },
      });

      if (category.tracksBatches && existingBatches.some((b) => !b.lotCode)) {
        throwApiError(
          409,
          'category_stock_shape_conflict',
          'Existing stock rows without lotCode conflict with switching to a batch-tracked category.',
        );
      }
      if (category.tracksExpiry && existingBatches.some((b) => !b.expiryDate)) {
        throwApiError(
          409,
          'category_stock_shape_conflict',
          'Existing stock rows without expiryDate conflict with switching to an expiry-tracked category.',
        );
      }
      if (!category.tracksBatches && existingBatches.some((b) => Boolean(b.lotCode))) {
        throwApiError(
          409,
          'category_stock_shape_conflict',
          'Existing stock rows with lotCode conflict with switching to a non-batch-tracked category.',
        );
      }
      if (!category.tracksExpiry && existingBatches.some((b) => Boolean(b.expiryDate))) {
        throwApiError(
          409,
          'category_stock_shape_conflict',
          'Existing stock rows with expiryDate conflict with switching to a non-expiry-tracked category.',
        );
      }
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        ...(input?.categoryId ? { categoryId: String(input.categoryId) } : {}),
        ...(input?.brandName ? { brandName: String(input.brandName).trim() } : {}),
        ...(input?.name ? { name: String(input.name).trim() } : {}),
        ...(input?.description ? { description: String(input.description).trim() } : {}),
        ...(input?.imageUrl !== undefined ? { imageUrl: input.imageUrl ? String(input.imageUrl).trim() : null } : {}),
        ...(input?.ingredients !== undefined ? { ingredients: input.ingredients ? String(input.ingredients).trim() : null } : {}),
        ...(input?.allergenInfo !== undefined ? { allergenInfo: input.allergenInfo ? String(input.allergenInfo).trim() : null } : {}),
        ...(input?.storageNotes !== undefined ? { storageNotes: input.storageNotes ? String(input.storageNotes).trim() : null } : {}),
        ...(input?.shelfLifeNotes !== undefined ? { shelfLifeNotes: input.shelfLifeNotes ? String(input.shelfLifeNotes).trim() : null } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
      },
      include: {
        category: true,
        variants: {
          include: {
            priceTiers: { orderBy: { minQuantity: 'asc' } },
            unitAvailabilities: { include: { productionUnit: { select: { id: true, name: true, status: true } } } },
            inventoryBatches: true,
          },
        },
      },
    });

    return this.serializeProductForManufacturer(updated);
  }

  async createVariant(req: any, productId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can create variants.');
    }
    const business = await this.accessService.requireBusiness(user);

    const product = await this.prisma.product.findFirst({
      where: { id: productId, businessId: business.id },
    });
    if (!product) {
      throwApiError(404, 'product_not_found', 'Product not found.');
    }

    const sku = String(input?.sku ?? '').trim();
    const displayName = String(input?.displayName ?? '').trim();
    const packageDescription = String(input?.packageDescription ?? displayName).trim();
    const saleUnit = String(input?.saleUnit ?? '').trim();
    const moq = Number(input?.moq);

    if (!isNonEmptyString(sku, 2, 64)) {
      throwApiError(400, 'validation_failed', 'SKU must be 2 to 64 characters.');
    }
    if (!isNonEmptyString(displayName, 2, 120) || !isNonEmptyString(saleUnit, 1, 64)) {
      throwApiError(400, 'validation_failed', 'displayName and saleUnit are required.');
    }
    if (!Number.isInteger(moq) || moq < 1) {
      throwApiError(400, 'validation_failed', 'moq must be a positive integer.');
    }

    const quantityIncrement =
      input?.quantityIncrement === null || input?.quantityIncrement === undefined
        ? null
        : Number(input.quantityIncrement);
    if (quantityIncrement !== null && (!Number.isInteger(quantityIncrement) || quantityIncrement <= 0)) {
      throwApiError(400, 'validation_failed', 'quantityIncrement must be a positive integer when provided.');
    }

    const duplicateSku = await this.prisma.productVariant.findUnique({
      where: { businessId_sku: { businessId: business.id, sku } },
    });
    if (duplicateSku) {
      throwApiError(409, 'duplicate_sku', `SKU ${sku} already exists for this business.`);
    }

    const variant = await this.prisma.productVariant.create({
      data: {
        productId: product.id,
        businessId: business.id,
        sku,
        displayName,
        packageDescription,
        packageSizeText: input?.packageSizeText ? String(input.packageSizeText).trim() : null,
        saleUnit,
        moq,
        quantityIncrement,
        imageUrl: input?.imageUrl ? String(input.imageUrl).trim() : null,
        status: 'active',
      },
      include: {
        priceTiers: true,
        unitAvailabilities: true,
      },
    });

    return {
      ...variant,
      quantityIncrementEnforced: Boolean(variant.quantityIncrement),
    };
  }

  async updateVariant(req: any, variantId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can update variants.');
    }
    const business = await this.accessService.requireBusiness(user);

    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, businessId: business.id },
      include: { product: { select: { id: true, status: true } } },
    });
    if (!existing) {
      throwApiError(404, 'variant_not_found', 'Product variant not found.');
    }

    const nextMoq = input?.moq !== undefined ? Number(input.moq) : existing.moq;
    if (!Number.isInteger(nextMoq) || nextMoq < 1) {
      throwApiError(400, 'validation_failed', 'moq must be a positive integer.');
    }

    let nextQuantityIncrement = existing.quantityIncrement;
    if (input?.quantityIncrement !== undefined) {
      if (input.quantityIncrement === null) {
        nextQuantityIncrement = null;
      } else {
        const parsedIncrement = Number(input.quantityIncrement);
        if (!Number.isInteger(parsedIncrement) || parsedIncrement <= 0) {
          throwApiError(400, 'validation_failed', 'quantityIncrement must be a positive integer when provided.');
        }
        nextQuantityIncrement = parsedIncrement;
      }
    }

    const status = input?.status ? (String(input.status) as VariantStatus) : undefined;
    if (status && !['active', 'inactive'].includes(status)) {
      throwApiError(400, 'validation_failed', 'status must be active or inactive.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.productVariant.update({
        where: { id: existing.id },
        data: {
          ...(input?.displayName ? { displayName: String(input.displayName).trim() } : {}),
          ...(input?.packageDescription ? { packageDescription: String(input.packageDescription).trim() } : {}),
          ...(input?.packageSizeText !== undefined ? { packageSizeText: input.packageSizeText ? String(input.packageSizeText).trim() : null } : {}),
          ...(input?.saleUnit ? { saleUnit: String(input.saleUnit).trim() } : {}),
          moq: nextMoq,
          ...(input?.quantityIncrement !== undefined ? { quantityIncrement: nextQuantityIncrement } : {}),
          ...(input?.imageUrl !== undefined ? { imageUrl: input.imageUrl ? String(input.imageUrl).trim() : null } : {}),
          ...(status ? { status } : {}),
        },
        include: {
          priceTiers: { orderBy: { minQuantity: 'asc' } },
          unitAvailabilities: true,
        },
      });

      await this.assertPublishedInvariantIfNeeded(tx, existing.product.id, existing.product.status);
      return saved;
    });

    return {
      ...updated,
      quantityIncrementEnforced: Boolean(updated.quantityIncrement),
    };
  }

  async replacePriceTiers(req: any, variantId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can manage price tiers.');
    }
    const business = await this.accessService.requireBusiness(user);

    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, businessId: business.id },
      include: { product: { select: { id: true, status: true } } },
    });
    if (!variant) {
      throwApiError(404, 'variant_not_found', 'Product variant not found.');
    }

    if (!Array.isArray(input?.tiers) || input.tiers.length === 0) {
      throwApiError(400, 'validation_failed', 'At least one price tier is required.');
    }

    const parsedTiers: Array<{ minQuantity: number; unitPricePaise: number }> = [];
    const seenQuantities = new Set<number>();

    for (const raw of input.tiers) {
      const minQuantity = Number(raw?.minQuantity);
      const unitPricePaise = Number(raw?.unitPricePaise);
      if (!Number.isInteger(minQuantity) || minQuantity < 1) {
        throwApiError(400, 'validation_failed', 'Each tier minQuantity must be an integer >= 1.');
      }
      if (!Number.isInteger(unitPricePaise) || unitPricePaise <= 0) {
        throwApiError(400, 'validation_failed', 'Each tier unitPricePaise must be a positive integer in paise.');
      }
      if (seenQuantities.has(minQuantity)) {
        throwApiError(409, 'duplicate_tier', `Duplicate minQuantity ${minQuantity} in tiers.`);
      }
      seenQuantities.add(minQuantity);
      parsedTiers.push({ minQuantity, unitPricePaise });
    }

    const lowestMin = Math.min(...parsedTiers.map((t) => t.minQuantity));
    if (lowestMin > variant.moq) {
      throwApiError(
        409,
        'tier_above_moq',
        `Lowest tier minQuantity (${lowestMin}) must be less than or equal to variant MOQ (${variant.moq}).`,
      );
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.priceTier.deleteMany({ where: { variantId: variant.id } });
      await tx.priceTier.createMany({
        data: parsedTiers.map((tier) => ({
          variantId: variant.id,
          minQuantity: tier.minQuantity,
          unitPricePaise: tier.unitPricePaise,
        })),
      });
      await this.assertPublishedInvariantIfNeeded(tx, variant.product.id, variant.product.status);

      return tx.priceTier.findMany({
        where: { variantId: variant.id },
        orderBy: { minQuantity: 'asc' },
      });
    });

    return saved;
  }

  async setVariantAvailability(req: any, variantId: string, input: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role !== 'manufacturer_owner') {
      throwApiError(403, 'owner_only', 'Only a manufacturer owner can configure unit availability.');
    }
    const business = await this.accessService.requireBusiness(user);

    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, businessId: business.id },
      include: { product: { select: { id: true, status: true } } },
    });
    if (!variant) {
      throwApiError(404, 'variant_not_found', 'Product variant not found.');
    }

    if (!Array.isArray(input?.units)) {
      throwApiError(400, 'validation_failed', 'units array is required.');
    }

    const unitIds = input.units.map((u: any) => String(u?.productionUnitId ?? ''));
    const ownedUnits = await this.prisma.productionUnit.findMany({
      where: { id: { in: unitIds }, businessId: business.id },
      select: { id: true },
    });
    if (ownedUnits.length !== new Set(unitIds).size) {
      throwApiError(404, 'production_unit_not_found', 'One or more production units were not found for this business.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const entry of input.units) {
        const productionUnitId = String(entry.productionUnitId);
        const isAvailable = Boolean(entry.isAvailable);
        await tx.variantUnitAvailability.upsert({
          where: {
            variantId_productionUnitId: {
              variantId: variant.id,
              productionUnitId,
            },
          },
          update: { isAvailable },
          create: {
            variantId: variant.id,
            productionUnitId,
            isAvailable,
          },
        });
      }

      await this.assertPublishedInvariantIfNeeded(tx, variant.product.id, variant.product.status);

      return tx.variantUnitAvailability.findMany({
        where: { variantId: variant.id },
        include: {
          productionUnit: { select: { id: true, name: true, status: true } },
        },
      });
    });

    return updated;
  }

  private async requireDiscoveryAccess(req: any) {
    const user = await this.accessService.requireUser(req);
    if (user.role === 'platform_admin') {
      return user;
    }
    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throwApiError(403, 'discovery_not_available', 'Retailer account required for marketplace discovery.');
    }
    const business = await this.accessService.requireBusiness(user);
    if (business.status !== 'approved') {
      throwApiError(403, 'discovery_not_available', 'Marketplace discovery is enabled once your retailer business is approved.');
    }
    return user;
  }

  private serializeDiscoveryManufacturer(business: any) {
    const verifiedCompliance = (business.complianceRecords ?? []).find((r: any) => {
      const today = new Date();
      const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
      return r.status === 'verified' && r.expiryDate >= todayUtc;
    });

    return {
      id: business.id,
      displayName: business.displayName,
      legalName: business.legalName,
      email: business.email,
      phone: business.phone,
      submittedDetails: business.submittedDetails,
      gstin: business.gstin,
      fssaiNumber: business.fssaiNumber,
      registeredAddress: business.registeredAddress,
      deliverySettings: business.manufacturerDeliverySettings,
      complianceSummary: {
        hasVerifiedFssai: Boolean(verifiedCompliance),
        latestStatus: business.complianceRecords?.[0]?.status ?? null,
        fssaiNumber: verifiedCompliance?.fssaiNumber ?? business.fssaiNumber ?? null,
        licenceType: verifiedCompliance?.licenceType ?? null,
        expiryDate: verifiedCompliance?.expiryDate
          ? verifiedCompliance.expiryDate.toISOString().slice(0, 10)
          : null,
        governmentRegistryVerified: false,
      },
      publishedProductCount: business._count?.products ?? undefined,
    };
  }

  async discoverManufacturers(req: any, query: { q?: string; city?: string; state?: string }) {
    const viewer = await this.requireDiscoveryAccess(req);
    const demoScope = this.accessService.getDiscoveryManufacturerScope?.(viewer) ?? {};

    const q = query.q?.trim();
    const city = query.city?.trim();
    const state = query.state?.trim();

    const manufacturers = await this.prisma.business.findMany({
      where: {
        ...demoScope,
        type: 'manufacturer',
        status: 'approved',
        ...(q
          ? {
              OR: [
                { displayName: { contains: q, mode: 'insensitive' } },
                { legalName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
        ...(city || state
          ? {
              registeredAddress: {
                ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
                ...(state ? { state: { equals: state, mode: 'insensitive' } } : {}),
              },
            }
          : {}),
      },
      include: {
        registeredAddress: true,
        manufacturerDeliverySettings: true,
        complianceRecords: {
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
        _count: {
          select: {
            products: { where: { status: 'published' } },
          },
        },
      },
      orderBy: { displayName: 'asc' },
    });

    return manufacturers.map((m) => this.serializeDiscoveryManufacturer(m));
  }

  async discoverManufacturerById(req: any, manufacturerId: string) {
    const viewer = await this.requireDiscoveryAccess(req);
    const demoScope = this.accessService.getDiscoveryManufacturerScope?.(viewer) ?? {};

    const manufacturer = await this.prisma.business.findFirst({
      where: {
        ...demoScope,
        id: manufacturerId,
        type: 'manufacturer',
        status: 'approved',
      },
      include: {
        registeredAddress: true,
        manufacturerDeliverySettings: true,
        complianceRecords: {
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
      },
    });

    if (!manufacturer) {
      throwApiError(404, 'manufacturer_not_found', 'Manufacturer not found.');
    }

    const products = await this.discoverProducts(req, { manufacturerId: manufacturer.id });

    return {
      manufacturer: this.serializeDiscoveryManufacturer(manufacturer),
      products,
    };
  }

  async discoverProducts(
    req: any,
    query: { q?: string; categoryId?: string; manufacturerId?: string; brandName?: string; city?: string; state?: string },
  ) {
    const viewer = await this.requireDiscoveryAccess(req);
    const demoScope = this.accessService.getDiscoveryManufacturerScope?.(viewer) ?? {};

    const q = query.q?.trim();
    const city = query.city?.trim();
    const state = query.state?.trim();

    const where: Prisma.ProductWhereInput = {
      status: 'published',
      business: {
        ...demoScope,
        type: 'manufacturer',
        status: 'approved',
        ...(city || state
          ? {
              registeredAddress: {
                ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
                ...(state ? { state: { equals: state, mode: 'insensitive' } } : {}),
              },
            }
          : {}),
      },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.manufacturerId ? { businessId: query.manufacturerId } : {}),
      ...(query.brandName ? { brandName: { equals: query.brandName, mode: 'insensitive' } } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { brandName: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              {
                variants: {
                  some: {
                    status: 'active',
                    OR: [
                      { displayName: { contains: q, mode: 'insensitive' } },
                      { sku: { contains: q, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const products = await this.prisma.product.findMany({
      where,
      include: {
        category: true,
        business: {
          include: {
            registeredAddress: true,
            manufacturerDeliverySettings: true,
            complianceRecords: {
              orderBy: { createdAt: 'desc' },
              take: 3,
            },
          },
        },
        variants: {
          where: { status: 'active' },
          include: {
            priceTiers: { orderBy: { minQuantity: 'asc' } },
            unitAvailabilities: {
              where: {
                isAvailable: true,
                productionUnit: { status: 'active' },
              },
              include: {
                productionUnit: { select: { id: true, name: true, status: true } },
              },
            },
            inventoryBatches: {
              where: {
                productionUnit: { status: 'active' },
              },
              select: {
                productionUnitId: true,
                lotCode: true,
                manufacturingDate: true,
                expiryDate: true,
                quantityOnHand: true,
                quantityReserved: true,
              },
              orderBy: { expiryDate: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ brandName: 'asc' }, { name: 'asc' }],
    });

    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    return products.map((product) => {
      const manufacturer = this.serializeDiscoveryManufacturer(product.business);
      const variants = product.variants.map((variant) => {
        const availableUnitIds = new Set(variant.unitAvailabilities.map((u) => u.productionUnitId));
        const activeBatches = variant.inventoryBatches.filter(
          (b) =>
            availableUnitIds.has(b.productionUnitId) &&
            b.quantityOnHand - b.quantityReserved > 0 &&
            (b.expiryDate === null || b.expiryDate >= todayUtc),
        );
        const availableStock = activeBatches.reduce(
          (sum, b) => sum + (b.quantityOnHand - b.quantityReserved),
          0,
        );
        const datedBatches = activeBatches.filter((b) => b.expiryDate !== null);
        const earliestExpiryDate = datedBatches[0]?.expiryDate
          ? datedBatches[0].expiryDate.toISOString().slice(0, 10)
          : null;
        const mfgDates = activeBatches
          .filter((b) => b.manufacturingDate !== null)
          .map((b) => b.manufacturingDate!.toISOString().slice(0, 10))
          .sort();
        const latestManufacturingDate = mfgDates.length > 0 ? mfgDates[mfgDates.length - 1] : null;

        return {
          id: variant.id,
          productId: variant.productId,
          sku: variant.sku,
          displayName: variant.displayName,
          packageDescription: variant.packageDescription,
          packageSizeText: variant.packageSizeText,
          saleUnit: variant.saleUnit,
          moq: variant.moq,
          quantityIncrement: variant.quantityIncrement,
          quantityIncrementEnforced: Boolean(variant.quantityIncrement),
          imageUrl: variant.imageUrl ?? product.imageUrl,
          priceTiers: variant.priceTiers,
          isAvailableAtAnyUnit: variant.unitAvailabilities.length > 0,
          availableUnitCount: variant.unitAvailabilities.length,
          availableStock,
          earliestExpiryDate,
          latestManufacturingDate,
          sampleLotCode: activeBatches[0]?.lotCode ?? null,
        };
      });

      return {
        id: product.id,
        businessId: product.businessId,
        brandName: product.brandName,
        name: product.name,
        description: product.description,
        imageUrl: product.imageUrl,
        ingredients: product.ingredients,
        allergenInfo: product.allergenInfo,
        storageNotes: product.storageNotes,
        shelfLifeNotes: product.shelfLifeNotes,
        category: product.category,
        manufacturer,
        variants,
      };
    });
  }
}
