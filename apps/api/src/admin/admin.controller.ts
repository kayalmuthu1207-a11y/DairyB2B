import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { AdminService } from './admin.service';

@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('businesses')
  async listBusinesses(@Req() req: Request, @Query('status') status?: string, @Query('type') type?: string) {
    return this.adminService.listBusinesses(req, status, type);
  }

  @Get('businesses/:id')
  async getBusiness(@Req() req: Request, @Param('id') id: string) {
    return this.adminService.getBusiness(req, id);
  }

  @Post('businesses/:id/approve')
  async approveBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateBusinessStatus(req, id, 'approved', body?.reviewNote);
  }

  @Post('businesses/:id/reject')
  async rejectBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateBusinessStatus(req, id, 'rejected', body?.reviewNote);
  }

  @Post('businesses/:id/suspend')
  async suspendBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateBusinessStatus(req, id, 'suspended', body?.reviewNote);
  }

  @Post('businesses/:id/reactivate')
  async reactivateBusiness(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateBusinessStatus(req, id, 'approved', body?.reviewNote);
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
  async getCategories(@Req() req: Request) {
    return this.adminService.listCategories(req);
  }

  @Post('categories')
  async createCategory(@Req() req: Request, @Body() body: any) {
    return this.adminService.createCategory(req, body);
  }

  @Patch('categories/:id')
  async updateCategory(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateCategory(req, id, body);
  }
}
