import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BusinessType, LocationStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { AuthService } from '../auth/auth.service.js';
import { AccessService } from '../common/access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  businessId: true,
  mustChangePassword: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class BusinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly accessService: AccessService,
  ) {}

  async requireAuthUser(req: any) {
    return this.accessService.requireUser(req);
  }

  private async getBusinessForUser(userId: string) {
    const user = await this.authService.getUserById(userId);
    if (!user.businessId) {
      throw new NotFoundException('business_not_found');
    }

    const business = await this.prisma.business.findUnique({
      where: { id: user.businessId },
      include: {
        registeredAddress: true,
        manufacturerDeliverySettings: true,
        complianceRecords: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!business) {
      throw new NotFoundException('business_not_found');
    }

    return { user, business };
  }

  private requireBusinessOwner(user: { role: UserRole }, business: { type: BusinessType }) {
    if (user.role !== 'manufacturer_owner' && user.role !== 'retailer_owner') {
      throw new ForbiddenException('owner_only');
    }

    if (
      (user.role === 'manufacturer_owner' && business.type !== 'manufacturer') ||
      (user.role === 'retailer_owner' && business.type !== 'retailer')
    ) {
      throw new ForbiddenException('wrong_business_type');
    }
  }

  private async validateStaffAssignments(
    businessId: string,
    type: BusinessType,
    assignments: unknown,
    allowEmpty = false,
  ): Promise<Array<{ productionUnitId?: string; retailerBranchId?: string }>> {
    if (!Array.isArray(assignments) || (!allowEmpty && assignments.length === 0)) {
      throw new BadRequestException('at least one valid assignment is required');
    }

    const validated: Array<{ productionUnitId?: string; retailerBranchId?: string }> = [];
    for (const assignment of assignments) {
      if (!assignment || typeof assignment !== 'object') {
        throw new BadRequestException('each assignment requires a valid location id');
      }

      const values = assignment as Record<string, unknown>;
      const productionUnitId = typeof values.productionUnitId === 'string' ? values.productionUnitId : '';
      const retailerBranchId = typeof values.retailerBranchId === 'string' ? values.retailerBranchId : '';
      if (type === 'manufacturer' && productionUnitId && !retailerBranchId) {
        validated.push({ productionUnitId });
      } else if (type === 'retailer' && retailerBranchId && !productionUnitId) {
        validated.push({ retailerBranchId });
      } else {
        throw new BadRequestException('assignment location must belong to the business type');
      }
    }

    if (type === 'manufacturer') {
      const ids = validated.flatMap((assignment) => assignment.productionUnitId ? [assignment.productionUnitId] : []);
      if (ids.length !== validated.length) {
        throw new BadRequestException('manufacturer assignments require a production unit id');
      }
      if (new Set(ids).size !== ids.length) {
        throw new BadRequestException('duplicate production unit assignments are not allowed');
      }
      const count = await this.prisma.productionUnit.count({ where: { id: { in: ids }, businessId } });
      if (count !== ids.length) {
        throw new ForbiddenException('assignment_not_in_business');
      }
    } else {
      const ids = validated.flatMap((assignment) => assignment.retailerBranchId ? [assignment.retailerBranchId] : []);
      if (ids.length !== validated.length) {
        throw new BadRequestException('retailer assignments require a branch id');
      }
      if (new Set(ids).size !== ids.length) {
        throw new BadRequestException('duplicate branch assignments are not allowed');
      }
      const count = await this.prisma.retailerBranch.count({ where: { id: { in: ids }, businessId } });
      if (count !== ids.length) {
        throw new ForbiddenException('assignment_not_in_business');
      }
    }

    return validated;
  }

  async createBusiness(userId: string, input: any) {
    const user = await this.authService.getUserById(userId);

    if (user.businessId) {
      throw new ConflictException('business_already_exists');
    }

    if (!['manufacturer_owner', 'retailer_owner'].includes(user.role)) {
      throw new ForbiddenException('owner_only');
    }

    const addressInput = input?.address;
    if (!addressInput?.line1 || !addressInput?.city || !addressInput?.state || !addressInput?.postalCode) {
      throw new BadRequestException('address is required');
    }

    const type: BusinessType = user.role === 'manufacturer_owner' ? 'manufacturer' : 'retailer';
    const existingBusiness = await this.prisma.business.findFirst({
      where: { createdByUserId: user.id },
    });

    if (existingBusiness) {
      throw new ConflictException('business_already_exists');
    }

    return this.prisma.$transaction(async (tx) => {
      const address = await tx.address.create({
        data: {
          line1: String(addressInput.line1),
          line2: addressInput.line2 ? String(addressInput.line2) : null,
          city: String(addressInput.city),
          state: String(addressInput.state),
          postalCode: String(addressInput.postalCode),
          country: 'IN',
        },
      });

      const business = await tx.business.create({
        data: {
          type,
          legalName: String(input.legalName ?? ''),
          displayName: String(input.displayName ?? ''),
          email: String(input.email ?? ''),
          phone: String(input.phone ?? ''),
          status: 'pending_review',
          registeredAddressId: address.id,
          submittedDetails: String(input.submittedDetails ?? ''),
          gstin: input.gstin ? String(input.gstin) : null,
          fssaiNumber: input.fssaiNumber ? String(input.fssaiNumber) : null,
          createdByUserId: user.id,
        },
        include: {
          registeredAddress: true,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { businessId: business.id },
      });

      return {
        ...business,
        reviewStatus: business.status,
      };
    });
  }

  async getCurrentBusiness(userId: string) {
    const { business } = await this.getBusinessForUser(userId);
    return business;
  }

  async updateCurrentBusiness(userId: string, input: any) {
    const { user, business } = await this.getBusinessForUser(userId);

    this.requireBusinessOwner(user, business);

    const updateData: any = {};
    if (input?.legalName) updateData.legalName = String(input.legalName);
    if (input?.displayName) updateData.displayName = String(input.displayName);
    if (input?.email) updateData.email = String(input.email);
    if (input?.phone) updateData.phone = String(input.phone);
    if (input?.submittedDetails) updateData.submittedDetails = String(input.submittedDetails);
    if (input?.gstin !== undefined) updateData.gstin = input.gstin ? String(input.gstin) : null;
    if (input?.fssaiNumber !== undefined) updateData.fssaiNumber = input.fssaiNumber ? String(input.fssaiNumber) : null;

    await this.prisma.business.update({
      where: { id: business.id },
      data: updateData,
    });

    if (input?.address) {
      const address = input.address;
      await this.prisma.address.update({
        where: { id: business.registeredAddressId },
        data: {
          line1: address.line1 ?? business.registeredAddress.line1,
          line2: address.line2 ?? business.registeredAddress.line2,
          city: address.city ?? business.registeredAddress.city,
          state: address.state ?? business.registeredAddress.state,
          postalCode: address.postalCode ?? business.registeredAddress.postalCode,
          country: address.country ?? business.registeredAddress.country,
        },
      });
    }

    return this.prisma.business.findUnique({
      where: { id: business.id },
      include: {
        registeredAddress: true,
        manufacturerDeliverySettings: true,
        complianceRecords: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async getDeliverySettings(userId: string) {
    const { business } = await this.getBusinessForUser(userId);
    if (business.type !== 'manufacturer') {
      throw new ForbiddenException('wrong_business_type');
    }
    return business.manufacturerDeliverySettings ?? null;
  }

  async upsertDeliverySettings(userId: string, input: any) {
    const { user, business } = await this.getBusinessForUser(userId);
    this.requireBusinessOwner(user, business);
    if (business.type !== 'manufacturer') {
      throw new ForbiddenException('wrong_business_type');
    }

    const chargePaise = Number(input?.chargePaise ?? 0);
    if (Number.isNaN(chargePaise) || chargePaise < 0) {
      throw new BadRequestException('chargePaise is required and must be >= 0');
    }

    const minimumOrderPaise = input?.minimumOrderPaise === null || input?.minimumOrderPaise === undefined
      ? null
      : Number(input.minimumOrderPaise);

    if (minimumOrderPaise !== null && (Number.isNaN(minimumOrderPaise) || minimumOrderPaise < 0)) {
      throw new BadRequestException('minimumOrderPaise must be >= 0 when provided');
    }

    const row = await this.prisma.manufacturerDeliverySetting.upsert({
      where: { businessId: business.id },
      update: {
        chargePaise,
        conditionsNote: input?.conditionsNote ?? null,
        minimumOrderPaise,
      },
      create: {
        businessId: business.id,
        chargePaise,
        conditionsNote: input?.conditionsNote ?? null,
        minimumOrderPaise,
      },
    });

    return row;
  }

  async updateExpiryAlert(userId: string, input: any) {
    const { user, business } = await this.getBusinessForUser(userId);
    this.requireBusinessOwner(user, business);
    if (business.type !== 'manufacturer') {
      throw new ForbiddenException('wrong_business_type');
    }

    const value = input?.expiryAlertLeadDays;
    const nextValue = value === null || value === undefined ? null : Number(value);
    if (nextValue !== null && (!Number.isInteger(nextValue) || nextValue < 0)) {
      throw new BadRequestException('expiryAlertLeadDays must be a non-negative integer or null');
    }

    const updated = await this.prisma.business.update({
      where: { id: business.id },
      data: { expiryAlertLeadDays: nextValue },
      include: { registeredAddress: true },
    });

    return updated;
  }

  async listProductionUnits(userId: string) {
    const user = await this.authService.getUserById(userId);
    if (user.businessId === null) {
      throw new ForbiddenException('business_required');
    }

    if (user.role !== 'manufacturer_owner' && user.role !== 'manufacturer_staff') {
      throw new ForbiddenException('wrong_business_type');
    }

    const business = await this.prisma.business.findUnique({ where: { id: user.businessId } });
    if (!business || business.type !== 'manufacturer') {
      throw new ForbiddenException('wrong_business_type');
    }

    if (user.role === 'manufacturer_owner') {
      return this.prisma.productionUnit.findMany({
        where: { businessId: business.id },
        include: { address: true },
      });
    }

    const assignments = await this.prisma.staffAssignment.findMany({
      where: { userId: user.id, productionUnitId: { not: null } },
      include: { productionUnit: { include: { address: true } } },
    });

    return assignments.map((assignment) => assignment.productionUnit);
  }

  async createProductionUnit(userId: string, input: any) {
    const user = await this.authService.getUserById(userId);
    if (user.role !== 'manufacturer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const business = await this.prisma.business.findUnique({ where: { id: user.businessId ?? '' } });
    if (!business || business.type !== 'manufacturer') {
      throw new ForbiddenException('wrong_business_type');
    }

    const addressInput = input?.address;
    if (!addressInput?.line1 || !addressInput?.city || !addressInput?.state || !addressInput?.postalCode) {
      throw new BadRequestException('unit address is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const address = await tx.address.create({
        data: {
          line1: String(addressInput.line1),
          line2: addressInput.line2 ? String(addressInput.line2) : null,
          city: String(addressInput.city),
          state: String(addressInput.state),
          postalCode: String(addressInput.postalCode),
          country: 'IN',
        },
      });

      return tx.productionUnit.create({
        data: {
          businessId: business.id,
          name: String(input.name),
          addressId: address.id,
          contactName: String(input.contactName ?? ''),
          contactPhone: String(input.contactPhone ?? ''),
          status: (input.status ?? 'active') as LocationStatus,
        },
        include: { address: true },
      });
    });
  }

  async updateProductionUnit(userId: string, unitId: string, input: any) {
    const user = await this.authService.getUserById(userId);
    if (user.role !== 'manufacturer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const unit = await this.prisma.productionUnit.findFirst({
      where: { id: unitId, businessId: user.businessId ?? undefined },
    });

    if (!unit) {
      throw new NotFoundException('production_unit_not_found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (input?.name) {
        await tx.productionUnit.update({
          where: { id: unitId },
          data: { name: String(input.name) },
        });
      }

      if (input?.contactName || input?.contactPhone) {
        await tx.productionUnit.update({
          where: { id: unitId },
          data: {
            contactName: input.contactName ? String(input.contactName) : unit.contactName,
            contactPhone: input.contactPhone ? String(input.contactPhone) : unit.contactPhone,
          },
        });
      }

      if (input?.status) {
        await tx.productionUnit.update({
          where: { id: unitId },
          data: { status: input.status as LocationStatus },
        });
      }

      if (input?.address) {
        await tx.address.update({
          where: { id: unit.addressId },
          data: {
            line1: input.address.line1 ?? undefined,
            line2: input.address.line2 ?? undefined,
            city: input.address.city ?? undefined,
            state: input.address.state ?? undefined,
            postalCode: input.address.postalCode ?? undefined,
          },
        });
      }

      return tx.productionUnit.findUnique({
        where: { id: unitId },
        include: { address: true },
      });
    });
  }

  async listBranches(userId: string) {
    const user = await this.authService.getUserById(userId);
    if (!user.businessId) {
      throw new ForbiddenException('business_required');
    }

    if (user.role !== 'retailer_owner' && user.role !== 'retailer_staff') {
      throw new ForbiddenException('wrong_business_type');
    }

    const business = await this.prisma.business.findUnique({ where: { id: user.businessId } });
    if (!business || business.type !== 'retailer') {
      throw new ForbiddenException('wrong_business_type');
    }

    if (user.role === 'retailer_owner') {
      return this.prisma.retailerBranch.findMany({
        where: { businessId: business.id },
        include: { address: true },
      });
    }

    const assignments = await this.prisma.staffAssignment.findMany({
      where: { userId: user.id, retailerBranchId: { not: null } },
      include: { retailerBranch: { include: { address: true } } },
    });

    return assignments.map((assignment) => assignment.retailerBranch);
  }

  async createBranch(userId: string, input: any) {
    const user = await this.authService.getUserById(userId);
    if (user.role !== 'retailer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const business = await this.prisma.business.findUnique({ where: { id: user.businessId ?? '' } });
    if (!business || business.type !== 'retailer') {
      throw new ForbiddenException('wrong_business_type');
    }

    const addressInput = input?.address;
    if (!addressInput?.line1 || !addressInput?.city || !addressInput?.state || !addressInput?.postalCode) {
      throw new BadRequestException('branch address is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const address = await tx.address.create({
        data: {
          line1: String(addressInput.line1),
          line2: addressInput.line2 ? String(addressInput.line2) : null,
          city: String(addressInput.city),
          state: String(addressInput.state),
          postalCode: String(addressInput.postalCode),
          country: 'IN',
        },
      });

      return tx.retailerBranch.create({
        data: {
          businessId: business.id,
          name: String(input.name),
          addressId: address.id,
          contactName: String(input.contactName ?? ''),
          contactPhone: String(input.contactPhone ?? ''),
          status: (input.status ?? 'active') as LocationStatus,
        },
        include: { address: true },
      });
    });
  }

  async updateBranch(userId: string, branchId: string, input: any) {
    const user = await this.authService.getUserById(userId);
    if (user.role !== 'retailer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const branch = await this.prisma.retailerBranch.findFirst({
      where: { id: branchId, businessId: user.businessId ?? undefined },
    });

    if (!branch) {
      throw new NotFoundException('retailer_branch_not_found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (input?.name) {
        await tx.retailerBranch.update({
          where: { id: branchId },
          data: { name: String(input.name) },
        });
      }

      if (input?.contactName || input?.contactPhone) {
        await tx.retailerBranch.update({
          where: { id: branchId },
          data: {
            contactName: input.contactName ? String(input.contactName) : branch.contactName,
            contactPhone: input.contactPhone ? String(input.contactPhone) : branch.contactPhone,
          },
        });
      }

      if (input?.status) {
        await tx.retailerBranch.update({
          where: { id: branchId },
          data: { status: input.status as LocationStatus },
        });
      }

      if (input?.address) {
        await tx.address.update({
          where: { id: branch.addressId },
          data: {
            line1: input.address.line1 ?? undefined,
            line2: input.address.line2 ?? undefined,
            city: input.address.city ?? undefined,
            state: input.address.state ?? undefined,
            postalCode: input.address.postalCode ?? undefined,
          },
        });
      }

      return tx.retailerBranch.findUnique({
        where: { id: branchId },
        include: { address: true },
      });
    });
  }

  async listBusinessStaff(userId: string) {
    const user = await this.authService.getUserById(userId);
    if (!user.businessId) {
      throw new ForbiddenException('business_required');
    }

    const business = await this.prisma.business.findUnique({ where: { id: user.businessId } });
    if (!business) {
      throw new NotFoundException('business_not_found');
    }
    this.requireBusinessOwner(user, business);

    return this.prisma.user.findMany({
      where: {
        businessId: user.businessId,
        role: { in: user.role === 'manufacturer_owner' ? ['manufacturer_staff'] : ['retailer_staff'] },
      },
      select: {
        ...SAFE_USER_SELECT,
        assignments: {
          include: {
            productionUnit: true,
            retailerBranch: true,
          },
        },
      },
    });
  }

  async createStaff(userId: string, input: any) {
    const owner = await this.authService.getUserById(userId);
    if (owner.role !== 'manufacturer_owner' && owner.role !== 'retailer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const business = await this.prisma.business.findUnique({ where: { id: owner.businessId ?? '' } });
    if (!business) {
      throw new NotFoundException('business_not_found');
    }
    this.requireBusinessOwner(owner, business);

    const email = String(input?.email ?? '').trim().toLowerCase();
    const fullName = String(input?.fullName ?? '').trim();
    const initialPassword = String(input?.initialPassword ?? '');
    if (
      !email ||
      !fullName ||
      initialPassword.length < 12 ||
      initialPassword.length > 72 ||
      !/[A-Za-z]/.test(initialPassword) ||
      !/[0-9]/.test(initialPassword)
    ) {
      throw new BadRequestException(
        'valid email, fullName, and initialPassword (12-72 characters with at least one letter and one number) are required',
      );
    }

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('email_in_use');
    }

    const assignments = await this.validateStaffAssignments(business.id, business.type, input?.assignments);
    const hashedPassword = await argon2.hash(initialPassword);
    const staffRole = business.type === 'manufacturer' ? 'manufacturer_staff' : 'retailer_staff';

    return this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email,
          passwordHash: hashedPassword,
          fullName,
          phone: input?.phone ? String(input.phone).trim() : null,
          role: staffRole as UserRole,
          businessId: business.id,
          mustChangePassword: true,
          status: 'active',
        },
        select: SAFE_USER_SELECT,
      });

      const createdAssignments = await Promise.all(
        assignments.map((assignment) =>
          tx.staffAssignment.create({ data: { userId: newUser.id, ...assignment } }),
        ),
      );

      return {
        user: newUser,
        assignments: createdAssignments,
      };
    });
  }

  async updateStaff(userId: string, staffId: string, input: any) {
    const owner = await this.authService.getUserById(userId);
    if (owner.role !== 'manufacturer_owner' && owner.role !== 'retailer_owner') {
      throw new ForbiddenException('owner_only');
    }

    const business = await this.prisma.business.findUnique({ where: { id: owner.businessId ?? '' } });
    if (!business) {
      throw new NotFoundException('business_not_found');
    }
    this.requireBusinessOwner(owner, business);

    const staffRole = business.type === 'manufacturer' ? 'manufacturer_staff' : 'retailer_staff';
    const staff = await this.prisma.user.findFirst({
      where: {
        id: staffId,
        businessId: owner.businessId ?? undefined,
        role: staffRole,
      },
      select: { id: true },
    });

    if (!staff) {
      throw new NotFoundException('staff_not_found');
    }

    if (input?.status !== undefined && input.status !== 'active' && input.status !== 'disabled') {
      throw new BadRequestException('status must be active or disabled');
    }

    const assignments = input?.assignments === undefined
      ? undefined
      : await this.validateStaffAssignments(business.id, business.type, input.assignments, true);

    return this.prisma.$transaction(async (transaction) => {
      if (input?.status) {
        await transaction.user.update({
          where: { id: staffId },
          data: { status: input.status },
        });
      }

      if (input?.status === 'disabled') {
        await transaction.refreshToken.updateMany({
          where: { userId: staffId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      if (assignments) {
        await transaction.staffAssignment.deleteMany({ where: { userId: staffId } });
        for (const assignment of assignments) {
          await transaction.staffAssignment.create({
            data: {
              userId: staffId,
              productionUnitId: assignment.productionUnitId ?? null,
              retailerBranchId: assignment.retailerBranchId ?? null,
            },
          });
        }
      }

      return transaction.user.findUnique({
        where: { id: staffId },
        select: {
          ...SAFE_USER_SELECT,
          assignments: true,
        },
      });
    });
  }

  async getCategories() {
    return this.prisma.productCategory.findMany({
      orderBy: { name: 'asc' },
    });
  }
}
