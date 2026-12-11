import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async requireAdmin(req: any) {
    const user = await this.authService.getUserFromRequest(req);
    if (user.role !== 'platform_admin') {
      throw new ForbiddenException('admin_only');
    }
    return user;
  }

  async listBusinesses(req: any, status?: string, type?: string) {
    await this.requireAdmin(req);

    return this.prisma.business.findMany({
      where: {
        ...(status ? { status: status as any } : {}),
        ...(type ? { type: type as any } : {}),
      },
      include: {
        registeredAddress: true,
        createdBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBusiness(req: any, businessId: string) {
    await this.requireAdmin(req);

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: {
        registeredAddress: true,
        createdBy: {
          select: { id: true, fullName: true, email: true },
        },
        reviewedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    if (!business) {
      throw new NotFoundException('business_not_found');
    }

    return business;
  }

  async updateBusinessStatus(req: any, businessId: string, status: 'approved' | 'rejected' | 'suspended', reviewNote?: string) {
    await this.requireAdmin(req);

    const business = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!business) {
      throw new NotFoundException('business_not_found');
    }

    return this.prisma.business.update({
      where: { id: businessId },
      data: {
        status,
        reviewNote: reviewNote ?? business.reviewNote ?? null,
        reviewedByUserId: (await this.requireAdmin(req)).id,
        reviewedAt: new Date(),
      },
      include: { registeredAddress: true },
    });
  }

  async disableUser(req: any, userId: string) {
    await this.requireAdmin(req);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user_not_found');
    }

    if (user.role === 'platform_admin') {
      throw new ForbiddenException('admin_cannot_disable');
    }

    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return this.prisma.user.update({
      where: { id: userId },
      data: { status: 'disabled' },
    });
  }

  async enableUser(req: any, userId: string) {
    await this.requireAdmin(req);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('user_not_found');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { status: 'active' },
    });
  }

  async listCategories(req: any) {
    await this.requireAdmin(req);
    return this.prisma.productCategory.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(req: any, input: any) {
    await this.requireAdmin(req);
    const name = String(input?.name ?? '').trim();
    const slug = String(input?.slug ?? '').trim();

    if (!name || !slug) {
      throw new BadRequestException('name and slug are required');
    }

    if (input?.tracksExpiry && !input?.tracksBatches) {
      throw new BadRequestException('tracksExpiry requires tracksBatches');
    }

    const existing = await this.prisma.productCategory.findFirst({
      where: { OR: [{ name }, { slug }] },
    });

    if (existing) {
      throw new ConflictException('category_exists');
    }

    return this.prisma.productCategory.create({
      data: {
        name,
        slug,
        tracksBatches: Boolean(input?.tracksBatches),
        tracksExpiry: Boolean(input?.tracksExpiry),
      },
    });
  }

  async updateCategory(req: any, categoryId: string, input: any) {
    await this.requireAdmin(req);

    const category = await this.prisma.productCategory.findUnique({ where: { id: categoryId } });
    if (!category) {
      throw new NotFoundException('category_not_found');
    }

    if (input?.tracksExpiry && !input?.tracksBatches) {
      throw new BadRequestException('tracksExpiry requires tracksBatches');
    }

    return this.prisma.productCategory.update({
      where: { id: categoryId },
      data: {
        name: input?.name ? String(input.name) : undefined,
        slug: input?.slug ? String(input.slug) : undefined,
        tracksBatches: input?.tracksBatches !== undefined ? Boolean(input.tracksBatches) : undefined,
        tracksExpiry: input?.tracksExpiry !== undefined ? Boolean(input.tracksExpiry) : undefined,
      },
    });
  }
}
