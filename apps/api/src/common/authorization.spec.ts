import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { User } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service.js';
import { BusinessService } from '../business/business.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ComplaintsService } from '../complaints/complaints.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from './access.service.js';
import { FileStorageService } from './file-storage.service.js';
import { UploadsService } from './uploads.service.js';
import { ALLOW_PASSWORD_CHANGE_PENDING_KEY, IS_PUBLIC_KEY, ROLES_KEY } from './auth.decorators.js';
import { AuthAndRolesGuard } from './auth.guard.js';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'user@example.test',
    passwordHash: 'never-exposed',
    fullName: 'Test User',
    phone: null,
    role: 'manufacturer_owner',
    businessId: 'mfg-biz-1',
    mustChangePassword: false,
    emailVerifiedAt: null,
    status: 'active',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeExecutionContext(requestObj: Record<string, unknown> = {}): ExecutionContext {
  const handler = () => undefined;
  class DummyController {}
  return {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => requestObj,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

describe('Authorization: Guards, Role Isolation, Business Scoping, and Staff Restrictions', () => {
  it('allows @Public routes without calling AccessService.requireUser', async () => {
    const requireUser = vi.fn();
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => (key === IS_PUBLIC_KEY ? true : undefined)),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: Reflector, useValue: reflector },
        { provide: AccessService, useValue: { requireUser } },
        {
          provide: AuthAndRolesGuard,
          useFactory: (r: Reflector, a: AccessService) => new AuthAndRolesGuard(r, a),
          inject: [Reflector, AccessService],
        },
      ],
    }).compile();

    const guard = moduleRef.get(AuthAndRolesGuard);
    await expect(guard.canActivate(makeExecutionContext())).resolves.toBe(true);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('enforces mustChangePassword on standard routes and allows @AllowPasswordChangePending routes', async () => {
    const pendingStaff = makeUser({ role: 'manufacturer_staff', mustChangePassword: true });
    const prismaMock = { staffAssignment: { findMany: vi.fn() }, business: { findUnique: vi.fn() } };
    const authMock = { getUserFromRequest: vi.fn().mockResolvedValue(pendingStaff) };
    const accessService = new AccessService(prismaMock as unknown as PrismaService, authMock as unknown as AuthService);

    await expect(accessService.requireUser({})).rejects.toThrow(ForbiddenException);
    await expect(accessService.requireUser({}, true)).resolves.toEqual(pendingStaff);

    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === ALLOW_PASSWORD_CHANGE_PENDING_KEY) return true;
        return undefined;
      }),
    };
    const guard = new AuthAndRolesGuard(reflector as unknown as Reflector, accessService);
    await expect(guard.canActivate(makeExecutionContext({}))).resolves.toBe(true);
  });

  it('restricts @Roles endpoints to platform_admin and rejects non-admin roles', async () => {
    let activeUser = makeUser({ role: 'platform_admin', businessId: null });
    const accessMock = { requireUser: vi.fn(async () => activeUser) };
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === ALLOW_PASSWORD_CHANGE_PENDING_KEY) return false;
        if (key === ROLES_KEY) return ['platform_admin'];
        return undefined;
      }),
    };
    const guard = new AuthAndRolesGuard(reflector as unknown as Reflector, accessMock as unknown as AccessService);

    await expect(guard.canActivate(makeExecutionContext())).resolves.toBe(true);

    activeUser = makeUser({ role: 'retailer_owner', businessId: 'ret-1' });
    await expect(guard.canActivate(makeExecutionContext())).rejects.toThrow(ForbiddenException);
  });

  it('enforces manufacturer and retailer business isolation and staff assignment scopes', async () => {
    const prismaMock = {
      productionUnit: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === 'unit-mfg1'
            ? { id: 'unit-mfg1', businessId: 'mfg-1', status: 'active', address: {} }
            : { id: 'unit-other', businessId: 'mfg-2', status: 'active', address: {} },
        ),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      retailerBranch: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === 'branch-ret1'
            ? { id: 'branch-ret1', businessId: 'ret-1', status: 'active', address: {} }
            : { id: 'branch-other', businessId: 'ret-2', status: 'active', address: {} },
        ),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      staffAssignment: {
        findMany: vi.fn(async ({ where }: { where: { userId: string; productionUnitId?: unknown; retailerBranchId?: unknown } }) => {
          if (where.productionUnitId) return [{ productionUnitId: 'unit-mfg1' }];
          if (where.retailerBranchId) return [{ retailerBranchId: 'branch-ret1' }];
          return [];
        }),
      },
      user: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      business: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          type: where.id.startsWith('mfg') ? 'manufacturer' : 'retailer',
        })),
      },
    };
    const authMock = {
      getUserById: vi.fn(async (id: string) =>
        id === 'mfg-staff'
          ? makeUser({ id, role: 'manufacturer_staff', businessId: 'mfg-1' })
          : id === 'ret-staff'
            ? makeUser({ id, role: 'retailer_staff', businessId: 'ret-1' })
            : makeUser({ id, role: 'manufacturer_owner', businessId: 'mfg-1' }),
      ),
    };

    const access = new AccessService(prismaMock as unknown as PrismaService, authMock as unknown as AuthService);
    const businessService = new BusinessService(
      prismaMock as unknown as PrismaService,
      authMock as unknown as AuthService,
      access,
    );

    const mfgOwner = makeUser({ role: 'manufacturer_owner', businessId: 'mfg-1' });
    const retOwner = makeUser({ role: 'retailer_owner', businessId: 'ret-1' });
    const mfgStaff = makeUser({ id: 'mfg-staff', role: 'manufacturer_staff', businessId: 'mfg-1' });
    const retStaff = makeUser({ id: 'ret-staff', role: 'retailer_staff', businessId: 'ret-1' });

    // Cross-business & cross-type isolation
    await expect(access.assertManufacturerUnitAccess(mfgOwner, 'unit-other')).rejects.toThrow(NotFoundException);
    await expect(access.assertManufacturerUnitAccess(retOwner, 'unit-mfg1')).rejects.toThrow(ForbiddenException);
    await expect(access.assertRetailerBranchAccess(retOwner, 'branch-other')).rejects.toThrow(NotFoundException);
    await expect(access.assertRetailerBranchAccess(mfgOwner, 'branch-ret1')).rejects.toThrow(ForbiddenException);

    // Staff location assignment checks & owner-only creation blocks
    await expect(access.assertManufacturerUnitAccess(mfgStaff, 'unit-mfg1')).resolves.toMatchObject({ id: 'unit-mfg1' });
    await expect(access.assertManufacturerUnitAccess(mfgStaff, 'unit-unassigned')).rejects.toThrow(NotFoundException);
    await expect(access.assertRetailerBranchAccess(retStaff, 'branch-ret1')).resolves.toMatchObject({ id: 'branch-ret1' });
    await expect(access.assertRetailerBranchAccess(retStaff, 'branch-unassigned')).rejects.toThrow(NotFoundException);
    await expect(businessService.createProductionUnit('mfg-staff', {})).rejects.toThrow(ForbiddenException);
    await expect(businessService.createBranch('ret-staff', {})).rejects.toThrow(ForbiddenException);

    // Cross-business update denial + SAFE_USER_SELECT (no passwordHash)
    await expect(businessService.updateProductionUnit('mfg-owner', 'unit-other', { name: 'X' })).rejects.toThrow(NotFoundException);
    await businessService.listBusinessStaff('mfg-owner');
    const selectArg = prismaMock.user.findMany.mock.calls[0]?.[0]?.select;
    expect(selectArg).toBeDefined();
    expect(selectArg).not.toHaveProperty('passwordHash');
  });

  it('allows platform_admin complaint access without businessId while isolating business users and restricting staff updates', async () => {
    let currentUser = makeUser({ id: 'admin-1', role: 'platform_admin', businessId: null });
    const findMany = vi.fn().mockResolvedValue([]);
    const prismaMock = {
      complaint: {
        findMany,
        findUnique: vi.fn().mockResolvedValue({
          id: 'cmp-1',
          order: { id: 'ord-1', orderNumber: 'DL-0001', manufacturerBusinessId: 'mfg-1', retailerBusinessId: 'ret-1' },
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({ complaint: { update: vi.fn(async ({ where, data }) => ({ id: where.id, ...data })) } }),
      ),
    };
    const accessMock = {
      requireUser: vi.fn(async () => currentUser),
      getAssignedUnitIds: vi.fn().mockResolvedValue(['unit-1']),
      getAssignedBranchIds: vi.fn().mockResolvedValue(['branch-1']),
      notifyBusinessOwners: vi.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: PrismaService, useValue: prismaMock },
        { provide: AccessService, useValue: accessMock },
        {
          provide: ComplaintsService,
          useFactory: (p: PrismaService, a: AccessService) => new ComplaintsService(p, a, new FileStorageService(p), new UploadsService(p)),
          inject: [PrismaService, AccessService],
        },
      ],
    }).compile();

    const complaintsService = moduleRef.get(ComplaintsService);

    await complaintsService.listComplaints({});
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: {} }));

    currentUser = makeUser({ id: 'mfg-s', role: 'manufacturer_staff', businessId: 'mfg-1' });
    await complaintsService.listComplaints({});
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { order: { manufacturerBusinessId: 'mfg-1', productionUnitId: { in: ['unit-1'] } } } }),
    );
    await expect(complaintsService.updateComplaint({}, 'cmp-1', { status: 'in_review' })).rejects.toThrow(ForbiddenException);

    currentUser = makeUser({ id: 'mfg-2', role: 'manufacturer_owner', businessId: 'mfg-other' });
    await expect(complaintsService.updateComplaint({}, 'cmp-1', { status: 'in_review' })).rejects.toThrow(NotFoundException);
  });

  it('restricts authenticated demo users to read-only GET requests and denies mutations and admin roles', async () => {
    const demoUser = makeUser({
      id: 'demo-user-1',
      email: 'demo.manufacturer@dairylink.demo',
      role: 'manufacturer_owner',
      businessId: 'demo-biz-1',
    });
    const accessMock = {
      requireUser: vi.fn().mockResolvedValue(demoUser),
      isDemoUser: vi.fn(() => true),
    };
    let requiredRoles: string[] | undefined = ['manufacturer_owner'];
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === ALLOW_PASSWORD_CHANGE_PENDING_KEY) return false;
        if (key === ROLES_KEY) return requiredRoles;
        return undefined;
      }),
    };

    const guard = new AuthAndRolesGuard(
      reflector as unknown as Reflector,
      accessMock as unknown as AccessService,
    );

    await expect(guard.canActivate(makeExecutionContext({ method: 'GET' }))).resolves.toBe(true);
    await expect(guard.canActivate(makeExecutionContext({ method: 'POST' }))).rejects.toThrow(
      ForbiddenException,
    );
    await expect(guard.canActivate(makeExecutionContext({ method: 'PATCH' }))).rejects.toThrow(
      ForbiddenException,
    );
    await expect(guard.canActivate(makeExecutionContext({ method: 'DELETE' }))).rejects.toThrow(
      ForbiddenException,
    );

    requiredRoles = ['platform_admin', 'manufacturer_owner', 'retailer_owner'];
    await expect(guard.canActivate(makeExecutionContext({ method: 'GET' }))).resolves.toBe(true);

    requiredRoles = ['platform_admin'];
    await expect(guard.canActivate(makeExecutionContext({ method: 'GET' }))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('isolates marketplace discovery between demo retailers and real production retailers', async () => {
    const realUser = makeUser({ id: 'ret-real', email: 'buyer@real.test', role: 'retailer_owner', businessId: 'biz-real' });
    const demoUser = makeUser({ id: 'ret-demo', email: 'demo.retailer@dairylink.demo', role: 'retailer_owner', businessId: 'biz-demo' });

    const authMock = {
      getUserFromRequest: vi.fn(),
      isDemoEmail: vi.fn((email: string) => email === 'demo.retailer@dairylink.demo'),
      getConfiguredDemoEmails: vi.fn(() => ({
        enabled: true,
        manufacturerEmail: 'demo.manufacturer@dairylink.demo',
        retailerEmail: 'demo.retailer@dairylink.demo',
      })),
    };
    const prismaMock = {
      business: {
        findUnique: vi.fn().mockResolvedValue({ id: 'biz-1', status: 'approved', type: 'retailer' }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    const access = new AccessService(prismaMock as unknown as PrismaService, authMock as unknown as AuthService);
    const catalog = new CatalogService(prismaMock as unknown as PrismaService, access);

    await catalog.discoverManufacturers({ __authUser: realUser }, {});
    expect(prismaMock.business.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          users: { none: { email: 'demo.manufacturer@dairylink.demo' } },
        }),
      }),
    );

    await catalog.discoverManufacturers({ __authUser: demoUser }, {});
    expect(prismaMock.business.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          users: { some: { email: 'demo.manufacturer@dairylink.demo' } },
        }),
      }),
    );

    await catalog.discoverProducts({ __authUser: demoUser }, {});
    expect(prismaMock.product.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          business: expect.objectContaining({
            users: { some: { email: 'demo.manufacturer@dairylink.demo' } },
          }),
        }),
      }),
    );
  });
});
