import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import {
  AdminCreateCategoryDto,
  AdminListBusinessesQueryDto,
  AdminListUsersQueryDto,
  AdminReviewBusinessDto,
  AdminUpdateCategoryDto,
} from './admin.dto.js';
import { AdminService } from './admin.service.js';

@Roles('platform_admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('businesses')
  async listBusinesses(@Req() req: Request, @Query() query: AdminListBusinessesQueryDto) {
    return this.adminService.listBusinesses(req, query.status, query.type);
  }

  @Get('businesses/:id')
  async getBusiness(@Req() req: Request, @Param('id') id: string) {
    return this.adminService.getBusiness(req, id);
  }

  @Post('businesses/:id/approve')
  async approveBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: AdminReviewBusinessDto) {
    return this.adminService.updateBusinessStatus(req, id, 'approved', body?.reviewNote);
  }

  @Post('businesses/:id/reject')
  async rejectBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: AdminReviewBusinessDto) {
    return this.adminService.updateBusinessStatus(req, id, 'rejected', body?.reviewNote);
  }

  @Post('businesses/:id/suspend')
  async suspendBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: AdminReviewBusinessDto) {
    return this.adminService.updateBusinessStatus(req, id, 'suspended', body?.reviewNote);
  }

  @Post('businesses/:id/reactivate')
  async reactivateBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: AdminReviewBusinessDto) {
    return this.adminService.updateBusinessStatus(req, id, 'approved', body?.reviewNote);
  }

  @Get('users')
  async listUsers(@Req() req: Request, @Query() query: AdminListUsersQueryDto) {
    return this.adminService.listUsers(req, query);
  }

  @Post('users/:id/disable')
  async disableUser(@Req() req: Request, @Param('id') id: string) {
    return this.adminService.disableUser(req, id);
  }

  @Post('users/:id/enable')
  async enableUser(@Req() req: Request, @Param('id') id: string) {
    return this.adminService.enableUser(req, id);
  }

  @Get('activity')
  async getActivity(@Req() req: Request) {
    return this.adminService.getActivity(req);
  }

  @Get('categories')
  async listCategories(@Req() req: Request) {
    return this.adminService.listCategories(req);
  }

  @Post('categories')
  async createCategory(@Req() req: Request, @Body() body: AdminCreateCategoryDto) {
    return this.adminService.createCategory(req, body);
  }

  @Patch('categories/:id')
  async updateCategory(@Req() req: Request, @Param('id') id: string, @Body() body: AdminUpdateCategoryDto) {
    return this.adminService.updateCategory(req, id, body);
  }
}
